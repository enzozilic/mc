import { z } from 'zod';
import { inSequence } from '../lib/sequence';
import type { TenantTx } from '@atalaya/db';
import type { RequestContext } from '../context';
import { requirePermission } from '../context';
import { audit, emitEvent } from '../audit';
import { DomainError } from '../lib/errors';
import { can } from '../rbac';
import {
  activityProgress,
  availableActions,
  currentStep,
  planTransition,
  TRANSITIONS,
  type ActivityAction,
  type ActivityState,
} from '../implementation/workflow';
import { primaryFrameworkVersionId } from './compliance';
import { addVersion, storedFileSchema } from './documents';

/** Crea las OrgActivity que falten para las plantillas de la norma principal. */
async function ensureOrgActivities(tx: TenantTx, organizationId: string) {
  const fvId = await primaryFrameworkVersionId(tx);
  const templates = await tx.activityTemplate.findMany({
    where: { phase: { frameworkVersionId: fvId } },
    select: { id: true },
  });
  const existing = new Set(
    (await tx.orgActivity.findMany({ select: { activityTemplateId: true } })).map(
      (a) => a.activityTemplateId,
    ),
  );
  const missing = templates.filter((t) => !existing.has(t.id));
  if (missing.length > 0) {
    await tx.orgActivity.createMany({
      data: missing.map((t) => ({ organizationId, activityTemplateId: t.id })),
      skipDuplicates: true,
    });
  }
  return fvId;
}

export async function getImplementationOverview(ctx: RequestContext) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run(async (tx) => {
    const fvId = await ensureOrgActivities(tx, ctx.organization.id);
    const [phases, activities] = await inSequence([
      tx.activityPhase.findMany({
        where: { frameworkVersionId: fvId },
        orderBy: { number: 'asc' },
        include: {
          templates: {
            orderBy: { sortOrder: 'asc' },
            include: {
              requirements: { include: { requirement: { select: { code: true, kind: true } } } },
            },
          },
        },
      }),
      tx.orgActivity.findMany({
        include: { owner: { select: { user: { select: { name: true, email: true } } } } },
      }),
    ]);
    const byTemplate = new Map(activities.map((a) => [a.activityTemplateId, a]));
    const result = phases.map((p) => {
      const items = p.templates.flatMap((t) => {
        const a = byTemplate.get(t.id);
        if (!a) return [];
        return [
          {
            id: a.id,
            key: t.key,
            title: t.title,
            description: t.description,
            state: a.state as ActivityState,
            step: currentStep(a.state as ActivityState),
            disabled: a.disabled,
            owner: a.owner?.user ?? null,
            requirementCodes: t.requirements.map((r) => r.requirement.code),
          },
        ];
      });
      return {
        number: p.number,
        name: p.name,
        activities: items,
        progress: activityProgress(items),
      };
    });
    return { phases: result, progress: activityProgress(result.flatMap((p) => p.activities)) };
  });
}

export async function getActivity(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run(async (tx) => {
    const a = await tx.orgActivity.findUnique({
      where: { id },
      include: {
        activityTemplate: {
          include: {
            phase: true,
            requirements: {
              include: {
                requirement: { select: { id: true, code: true, title: true, kind: true } },
              },
            },
          },
        },
        transitions: { orderBy: { at: 'desc' } },
        links: { orderBy: { createdAt: 'asc' } },
        documents: {
          where: { deletedAt: null },
          include: { currentVersion: { include: { file: { select: { fileName: true } } } } },
        },
        owner: { select: { id: true, user: { select: { name: true, email: true } } } },
      },
    });
    if (!a) throw new DomainError('not_found');
    const state = a.state as ActivityState;
    const actions = availableActions(state)
      .filter((act) => act !== 'upload_final')
      .map((act) => ({
        action: act,
        allowed: can(ctx.membership.role, TRANSITIONS[act].permission),
        requiresNote: !!TRANSITIONS[act].requiresNote,
      }));
    return {
      ...a,
      state,
      step: currentStep(state),
      actions,
      canUploadFinal: state === 'awaiting_final_upload' && can(ctx.membership.role, 'sgsi:write'),
    };
  });
}

export const transitionSchema = z.object({
  action: z.enum(Object.keys(TRANSITIONS) as [ActivityAction, ...ActivityAction[]]),
  note: z.string().trim().max(2000).optional().nullable(),
});

async function applyTransition(
  tx: TenantTx,
  ctx: RequestContext,
  activityId: string,
  action: ActivityAction,
  note: string | null,
  hasFinalDocument = false,
) {
  const a = await tx.orgActivity.findUnique({ where: { id: activityId } });
  if (!a) throw new DomainError('not_found');
  const plan = planTransition({
    state: a.state as ActivityState,
    action,
    disabled: a.disabled,
    note,
    hasFinalDocument,
  });
  if (!plan.ok) throw new DomainError('conflict', plan.reason, { reason: plan.reason });
  requirePermission(ctx, plan.permission);
  const now = new Date();
  const updated = await tx.orgActivity.update({
    where: { id: a.id },
    data: {
      state: plan.to,
      ...(a.startedAt ? {} : { startedAt: now }),
      completedAt: plan.to === 'done' ? now : null,
    },
  });
  await tx.activityTransition.create({
    data: {
      organizationId: ctx.organization.id,
      orgActivityId: a.id,
      fromState: a.state,
      toState: plan.to,
      actorUserId: ctx.user.id,
      note,
    },
  });
  await audit(tx, ctx, {
    action: `activity.${action}`,
    entityType: 'OrgActivity',
    entityId: a.id,
    before: { state: a.state },
    after: { state: plan.to, note },
  });
  await emitEvent(tx, ctx, 'activity.transitioned', {
    activityId: a.id,
    action,
    from: a.state,
    to: plan.to,
  });
  return updated;
}

export async function transitionActivity(ctx: RequestContext, activityId: string, raw: unknown) {
  const { action, note } = transitionSchema.parse(raw);
  if (action === 'upload_final') {
    throw new DomainError('validation', 'Usa uploadFinalDocument para el paso 6');
  }
  return ctx.db.run((tx) => applyTransition(tx, ctx, activityId, action, note ?? null));
}

/**
 * Paso 6: sube el documento final ya aprobado en el paso 5. Crea (o versiona) el
 * documento en Documentos, lo enlaza a las evidencias de la actividad y avanza a
 * "Comunicar".
 */
export async function uploadFinalDocument(
  ctx: RequestContext,
  activityId: string,
  rawFile: unknown,
) {
  requirePermission(ctx, 'sgsi:write');
  const file = storedFileSchema.parse(rawFile);
  return ctx.db.run(async (tx) => {
    const a = await tx.orgActivity.findUnique({
      where: { id: activityId },
      include: {
        activityTemplate: { include: { requirements: true, evidences: true } },
        documents: { where: { deletedAt: null } },
      },
    });
    if (!a) throw new DomainError('not_found');
    if (a.state !== 'awaiting_final_upload' || a.disabled) {
      throw new DomainError('conflict', 'invalid_transition', { reason: 'invalid_transition' });
    }
    const tpl = a.activityTemplate;
    let doc = a.documents[0];
    if (!doc) {
      doc = await tx.document.create({
        data: {
          organizationId: ctx.organization.id,
          kind: 'policy',
          name: tpl.title,
          description: tpl.description,
          orgActivityId: a.id,
          ownerMembershipId: a.ownerMembershipId ?? ctx.membership.id,
        },
      });
    }
    // La aprobación ya ocurrió en el paso 5 (consta en ActivityTransition).
    const { version } = await addVersion(tx, ctx, doc.id, file, { approve: true });
    for (const ev of tpl.evidences) {
      const exists = await tx.documentRequirement.findFirst({
        where: {
          documentId: doc.id,
          requirementId: ev.requirementId,
          evidenceRequirementId: ev.id,
        },
      });
      if (!exists) {
        await tx.documentRequirement.create({
          data: {
            organizationId: ctx.organization.id,
            documentId: doc.id,
            requirementId: ev.requirementId,
            evidenceRequirementId: ev.id,
          },
        });
      }
    }
    await audit(tx, ctx, {
      action: 'document.version_uploaded',
      entityType: 'Document',
      entityId: doc.id,
      after: { version: version.versionLabel, fromActivity: a.id },
    });
    await emitEvent(tx, ctx, 'document.approved', { documentId: doc.id });
    const activity = await applyTransition(tx, ctx, a.id, 'upload_final', null, true);
    return { activity, documentId: doc.id, version };
  });
}

export const activityLinkSchema = z.object({
  title: z.string().trim().min(1).max(200),
  url: z.url('URL inválida').refine((u) => /^https?:\/\//i.test(u), 'Solo enlaces http(s)'),
});

/** Enlace al documento editable (Google Docs, SharePoint…) usado en el paso 2. */
export async function addActivityLink(ctx: RequestContext, activityId: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = activityLinkSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const a = await tx.orgActivity.findUnique({ where: { id: activityId } });
    if (!a) throw new DomainError('not_found');
    const link = await tx.activityLink.create({
      data: { organizationId: ctx.organization.id, orgActivityId: a.id, ...input },
    });
    await audit(tx, ctx, {
      action: 'activity.link_added',
      entityType: 'OrgActivity',
      entityId: a.id,
      after: link,
    });
    return link;
  });
}

export const activitySettingsSchema = z
  .object({
    ownerMembershipId: z.string().min(1).nullable().optional(),
    disabled: z.boolean().optional(),
    disabledReason: z.string().trim().max(500).nullable().optional(),
  })
  .refine((v) => !v.disabled || (v.disabledReason?.length ?? 0) >= 5, {
    message: 'Indica por qué se deshabilita',
    path: ['disabledReason'],
  });

export async function updateActivitySettings(
  ctx: RequestContext,
  activityId: string,
  raw: unknown,
) {
  requirePermission(ctx, 'sgsi:write');
  const input = activitySettingsSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const a = await tx.orgActivity.findUnique({ where: { id: activityId } });
    if (!a) throw new DomainError('not_found');
    if (input.ownerMembershipId) {
      const m = await tx.membership.findUnique({ where: { id: input.ownerMembershipId } });
      if (!m || m.status !== 'active') throw new DomainError('validation', 'Responsable inválido');
    }
    const updated = await tx.orgActivity.update({
      where: { id: a.id },
      data: {
        ...(input.ownerMembershipId !== undefined
          ? { ownerMembershipId: input.ownerMembershipId }
          : {}),
        ...(input.disabled !== undefined
          ? {
              disabled: input.disabled,
              disabledReason: input.disabled ? input.disabledReason : null,
            }
          : {}),
      },
    });
    await audit(tx, ctx, {
      action: 'activity.updated',
      entityType: 'OrgActivity',
      entityId: a.id,
      before: { owner: a.ownerMembershipId, disabled: a.disabled },
      after: { owner: updated.ownerMembershipId, disabled: updated.disabled },
    });
    return updated;
  });
}
