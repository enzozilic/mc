/**
 * Fase 4: Tareas, Primeros pasos, Centro de mando, Empresa y Plan.
 */
import { z } from 'zod';
import type { TenantDb, TenantTx } from '@atalaya/db';
import type { RequestContext } from '../context';
import { requirePermission } from '../context';
import { audit, emitEvent } from '../audit';
import { DomainError } from '../lib/errors';
import { optionalDateInput } from '../lib/input';
import { inSequence } from '../lib/sequence';
import { isValidTimeZone } from '../lib/dates';
import { documentStatus } from '../documents/lifecycle';
import {
  accessIssues,
  assetGaps,
  parseRiskMatrixConfig,
  riskGaps,
  riskLevel,
  riskScore,
} from '../registers/rules';
import {
  addDaysUtc,
  desiredAutomatedTasks,
  isOverdue,
  planTaskSync,
  storedSourceType,
  type Priority,
  type TaskCategory,
} from '../tasks/automation';
import { evaluateOnboarding, ONBOARDING_STEPS, type OnboardingFacts } from '../onboarding/steps';
import { activityProgress, type ActivityState } from '../implementation/workflow';
import { getComplianceOverview } from './compliance';

const CATEGORIES = [
  'staff',
  'members',
  'documents',
  'access',
  'assets',
  'risks',
  'app_security',
  'domains',
  'devices',
  'cloud',
  'pentest',
  'incidents',
  'trainings',
  'other',
] as const satisfies readonly TaskCategory[];
const PRIORITIES = [
  'very_high',
  'high',
  'medium',
  'low',
  'very_low',
] as const satisfies readonly Priority[];
const PRIORITY_RANK: Record<Priority, number> = {
  very_high: 0,
  high: 1,
  medium: 2,
  low: 3,
  very_low: 4,
};

export { CATEGORIES as TASK_CATEGORIES, PRIORITIES as TASK_PRIORITIES };

// ── Tareas ───────────────────────────────────────────────────────────────

export const taskFilterSchema = z.object({
  status: z.enum(['pending', 'completed', 'all']).default('pending'),
  category: z.enum(CATEGORIES).optional(),
  mine: z.coerce.boolean().optional(),
});

export async function listTasks(ctx: RequestContext, raw: unknown = {}) {
  requirePermission(ctx, 'sgsi:read');
  const f = taskFilterSchema.parse(raw);
  const rows = await ctx.db.run((tx) =>
    tx.task.findMany({
      where: {
        deletedAt: null,
        ...(f.status === 'all' ? {} : { status: f.status }),
        ...(f.category ? { category: f.category } : {}),
        ...(f.mine ? { assigneeMembershipId: ctx.membership.id } : {}),
      },
      include: {
        assignee: { select: { id: true, user: { select: { name: true, email: true } } } },
      },
      take: 500,
    }),
  );
  const now = new Date();
  return rows
    .map((t) => ({ ...t, overdue: isOverdue(t, now) }))
    .sort(
      (a, b) =>
        Number(b.overdue) - Number(a.overdue) ||
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
        (a.dueDate?.getTime() ?? Infinity) - (b.dueDate?.getTime() ?? Infinity),
    );
}

const optionalId = z
  .union([z.string().min(1), z.literal(''), z.null()])
  .optional()
  .transform((v) => (v === '' ? null : v));

const taskFields = {
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(240).optional().nullable(),
  category: z.enum(CATEGORIES),
  priority: z.enum(PRIORITIES).optional(),
  dueDate: optionalDateInput,
  assigneeMembershipId: optionalId,
};

export const taskSchema = z.object({
  ...taskFields,
  // Los formularios envían null en un select vacío; .default() solo cubre undefined.
  category: taskFields.category.nullish().transform((v) => v ?? 'other'),
  priority: taskFields.priority
    .unwrap()
    .nullish()
    .transform((v) => v ?? undefined),
});
/** Edición: sin valores por defecto (un `.partial()` los conservaría y pisaría la categoría). */
export const taskUpdateSchema = z.object(taskFields).partial();

async function assertMember(tx: TenantTx, id: string | null | undefined) {
  if (!id) return;
  const m = await tx.membership.findUnique({ where: { id } });
  if (!m || m.status !== 'active') throw new DomainError('validation', 'assignee_invalid');
}

export async function createTask(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = taskSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    await assertMember(tx, input.assigneeMembershipId);
    const rule = await tx.taskAssignmentRule.findFirst({ where: { category: input.category } });
    const t = await tx.task.create({
      data: {
        organizationId: ctx.organization.id,
        ...input,
        priority: input.priority ?? rule?.defaultPriority ?? 'medium',
        assigneeMembershipId: input.assigneeMembershipId ?? rule?.assigneeMembershipId ?? null,
        dueDate:
          input.dueDate === undefined && rule?.defaultDueDays
            ? addDaysUtc(new Date(), rule.defaultDueDays)
            : (input.dueDate ?? null),
      },
    });
    await audit(tx, ctx, { action: 'task.created', entityType: 'Task', entityId: t.id, after: t });
    if (t.assigneeMembershipId && t.assigneeMembershipId !== ctx.membership.id) {
      await emitEvent(tx, ctx, 'task.assigned', {
        taskId: t.id,
        membershipId: t.assigneeMembershipId,
        title: t.title,
      });
    }
    return t;
  });
}

async function manualTask(tx: TenantTx, id: string) {
  const t = await tx.task.findFirst({ where: { id, deletedAt: null } });
  if (!t) throw new DomainError('not_found');
  return t;
}

export async function updateTask(ctx: RequestContext, id: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = taskUpdateSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const before = await manualTask(tx, id);
    // En automáticas solo se reasigna, se prioriza o se fija fecha; el contenido lo define el origen.
    if (before.automated && (input.title || input.description !== undefined || input.category)) {
      throw new DomainError('conflict', 'automated_task_readonly');
    }
    await assertMember(tx, input.assigneeMembershipId);
    const t = await tx.task.update({ where: { id }, data: input });
    await audit(tx, ctx, {
      action: 'task.updated',
      entityType: 'Task',
      entityId: id,
      before,
      after: t,
    });
    const reassigned =
      t.assigneeMembershipId && t.assigneeMembershipId !== before.assigneeMembershipId;
    if (reassigned && t.assigneeMembershipId !== ctx.membership.id) {
      await emitEvent(tx, ctx, 'task.assigned', {
        taskId: t.id,
        membershipId: t.assigneeMembershipId,
        title: t.title,
      });
    }
    return t;
  });
}

export async function setTaskStatus(ctx: RequestContext, id: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const { status } = z.object({ status: z.enum(['pending', 'completed']) }).parse(raw);
  return ctx.db.run(async (tx) => {
    const before = await manualTask(tx, id);
    if (before.automated) throw new DomainError('conflict', 'automated_task_closes_itself');
    const t = await tx.task.update({
      where: { id },
      data: { status, completedAt: status === 'completed' ? new Date() : null },
    });
    await audit(tx, ctx, {
      action: `task.${status === 'completed' ? 'completed' : 'reopened'}`,
      entityType: 'Task',
      entityId: id,
    });
    return t;
  });
}

export async function deleteTask(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'sgsi:write');
  return ctx.db.run(async (tx) => {
    const before = await manualTask(tx, id);
    if (before.automated) throw new DomainError('conflict', 'automated_task_closes_itself');
    await tx.task.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(tx, ctx, { action: 'task.deleted', entityType: 'Task', entityId: id, before });
  });
}

export const assignmentRuleSchema = z.object({
  category: z.enum(CATEGORIES),
  assigneeMembershipId: optionalId,
  defaultPriority: z
    .enum(PRIORITIES)
    .nullish()
    .transform((v) => v ?? 'medium'),
  defaultDueDays: z.coerce.number().int().min(1).max(365).nullable().optional(),
});

export async function listAssignmentRules(ctx: RequestContext) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run((tx) => tx.taskAssignmentRule.findMany({ orderBy: { category: 'asc' } }));
}

/** Regla por categoría: responsable, prioridad y plazo por defecto (también para automáticas). */
export async function upsertAssignmentRule(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'settings:manage');
  const input = assignmentRuleSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    await assertMember(tx, input.assigneeMembershipId);
    const data = {
      assigneeMembershipId: input.assigneeMembershipId ?? null,
      defaultPriority: input.defaultPriority,
      defaultDueDays: input.defaultDueDays ?? null,
    };
    const r = await tx.taskAssignmentRule.upsert({
      where: {
        organizationId_category: { organizationId: ctx.organization.id, category: input.category },
      },
      update: data,
      create: { organizationId: ctx.organization.id, category: input.category, ...data },
    });
    await audit(tx, ctx, {
      action: 'task_rule.saved',
      entityType: 'TaskAssignmentRule',
      entityId: r.id,
      after: r,
    });
    return r;
  });
}

/**
 * Sincroniza las tareas automáticas con el estado de los módulos de origen
 * (idempotente). La llama el worker tras cada ráfaga de eventos y el job diario.
 */
export async function syncAutomatedTasks(db: TenantDb, organizationId: string, now = new Date()) {
  return db.run(async (tx) => {
    const [docs, assets, risks, grants, reviews, settings, existing, rules] = await inSequence([
      tx.document.findMany({
        where: { deletedAt: null, approvedAt: { not: null } },
        select: { id: true, name: true, approvedAt: true, expiresAt: true },
      }),
      tx.asset.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          code: true,
          name: true,
          classification: true,
          criticality: true,
          ownerPersonId: true,
        },
      }),
      tx.risk.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          code: true,
          name: true,
          ownerPersonId: true,
          inherentImpact: true,
          inherentProbability: true,
          treatment: true,
          treatmentDueDate: true,
          residualImpact: true,
          residualProbability: true,
          _count: { select: { controls: true } },
        },
      }),
      tx.accessGrant.findMany({
        select: {
          id: true,
          revokedAt: true,
          evidenceUrl: true,
          evidenceFileId: true,
          revocationEvidenceUrl: true,
          revocationEvidenceFileId: true,
          person: { select: { firstName: true, lastName: true, status: true } },
          system: { select: { name: true } },
        },
      }),
      tx.accessReviewCampaign.findMany({
        select: {
          id: true,
          name: true,
          status: true,
          dueAt: true,
          items: { select: { decision: true } },
        },
      }),
      tx.organizationSettings.findFirst(),
      tx.task.findMany({
        where: { automated: true, deletedAt: null },
        select: { id: true, sourceType: true, sourceId: true, status: true },
      }),
      tx.taskAssignmentRule.findMany(),
    ]);
    const [overdueCampaigns, openFindings, orphanIncidents] = await inSequence([
      tx.trainingCampaign.findMany({
        where: { dueAt: { lt: now } },
        select: {
          id: true,
          name: true,
          dueAt: true,
          assignments: { select: { status: true, person: { select: { status: true } } } },
        },
      }),
      tx.pentestFinding.findMany({
        where: { remediationStatus: { in: ['open', 'in_remediation', 'retest_failed'] } },
        select: { id: true, title: true, severity: true, project: { select: { name: true } } },
      }),
      tx.incident.findMany({
        where: { ownerMembershipId: null, status: { not: 'closed' } },
        select: { id: true, code: true, title: true, severity: true },
      }),
    ]);
    const failing = await tx.checkResult.findMany({
      where: { status: 'fail' },
      select: {
        id: true,
        targetRef: true,
        check: { select: { title: true, provider: true, severity: true } },
      },
    });
    const cfg = parseRiskMatrixConfig(settings?.riskMatrixConfig);
    const desired = desiredAutomatedTasks(
      {
        documents: docs.map((d) => ({ ...d, status: documentStatus(d, now) })),
        assets: assets.map((a) => ({ ...a, gaps: assetGaps(a) })),
        risks: risks.map((r) => ({
          ...r,
          gaps: riskGaps({ ...r, controlCount: r._count.controls }),
          residualLevel: riskLevel(safeScore(r.residualImpact, r.residualProbability, cfg), cfg),
        })),
        accessGrants: grants.map((g) => ({
          id: g.id,
          personName: `${g.person.firstName} ${g.person.lastName}`,
          systemName: g.system.name,
          issues: accessIssues({
            id: g.id,
            personStatus: g.person.status,
            revokedAt: g.revokedAt,
            hasGrantEvidence: Boolean(g.evidenceUrl || g.evidenceFileId),
            hasRevocationEvidence: Boolean(g.revocationEvidenceUrl || g.revocationEvidenceFileId),
          }),
        })),
        accessReviews: reviews.map((c) => ({
          ...c,
          pending: c.items.filter((i) => i.decision === 'pending').length,
        })),
        overdueTrainingCampaigns: overdueCampaigns
          .map((c) => ({
            id: c.id,
            name: c.name,
            dueAt: c.dueAt!,
            pending: c.assignments.filter(
              (a) => a.status !== 'passed' && a.person.status === 'active',
            ).length,
          }))
          .filter((c) => c.pending > 0),
        openFindings: openFindings.map((f) => ({
          id: f.id,
          title: f.title,
          severity: f.severity,
          project: f.project.name,
        })),
        incidentsWithoutOwner: orphanIncidents,
        failingChecks: failing.map((f) => ({
          id: f.id,
          title: f.check.title,
          provider: f.check.provider,
          targetRef: f.targetRef,
          severity: f.check.severity,
        })),
      },
      now,
    );
    const plan = planTaskSync(desired, existing);
    const ruleBy = new Map(rules.map((r) => [r.category, r]));
    for (const d of plan.create) {
      const rule = ruleBy.get(d.category);
      const created = await tx.task.create({
        data: {
          organizationId,
          title: d.title.slice(0, 200),
          description: d.description?.slice(0, 240) ?? null,
          category: d.category,
          priority: d.priority,
          dueDate:
            d.dueDate ?? (rule?.defaultDueDays ? addDaysUtc(now, rule.defaultDueDays) : null),
          assigneeMembershipId: rule?.assigneeMembershipId ?? null,
          automated: true,
          sourceType: storedSourceType(d),
          sourceId: d.sourceId,
        },
      });
      if (created.assigneeMembershipId) {
        await tx.domainEvent.create({
          data: {
            organizationId,
            type: 'task.assigned',
            payload: {
              taskId: created.id,
              membershipId: created.assigneeMembershipId,
              title: created.title,
              automated: true,
            },
          },
        });
      }
    }
    if (plan.complete.length > 0) {
      await tx.task.updateMany({
        where: { id: { in: plan.complete } },
        data: { status: 'completed', completedAt: now },
      });
    }
    if (plan.reopen.length > 0) {
      await tx.task.updateMany({
        where: { id: { in: plan.reopen } },
        data: { status: 'pending', completedAt: null },
      });
    }
    return {
      created: plan.create.length,
      completed: plan.complete.length,
      reopened: plan.reopen.length,
    };
  });
}

function safeScore(
  i: number | null,
  p: number | null,
  cfg: ReturnType<typeof parseRiskMatrixConfig>,
) {
  try {
    return riskScore(i, p, cfg);
  } catch {
    return null; // la escala cambió y el valor quedó fuera: lo marca riskGaps/la UI
  }
}

// ── Primeros pasos ───────────────────────────────────────────────────────

async function onboardingFacts(tx: TenantTx): Promise<OnboardingFacts> {
  const [
    people,
    trainingCampaigns,
    integrations,
    domains,
    devices,
    startedActivities,
    approvedDocuments,
    assets,
    risks,
    accessGrants,
    applicabilityDecisions,
    trust,
    salesMembers,
    members,
    committeeMembers,
  ] = await inSequence([
    tx.person.count(),
    tx.trainingCampaign.count(),
    tx.integration.count({ where: { status: 'connected' } }),
    tx.monitoredDomain.count(),
    tx.device.count(),
    tx.orgActivity.count({ where: { state: { not: 'not_started' } } }),
    tx.document.count({ where: { approvedAt: { not: null }, deletedAt: null } }),
    tx.asset.count({ where: { deletedAt: null } }),
    tx.risk.count({ where: { deletedAt: null } }),
    tx.accessGrant.count(),
    tx.controlApplicability.count(),
    tx.trustReport.findFirst({ select: { status: true } }),
    tx.membership.count({ where: { role: 'sales', status: 'active' } }),
    tx.membership.count({ where: { status: 'active' } }),
    tx.securityCommitteeMember.count(),
  ]);
  return {
    people,
    trainingCampaigns,
    integrations,
    domains,
    devices,
    startedActivities,
    approvedDocuments,
    assets,
    risks,
    accessGrants,
    applicabilityDecisions,
    trustReportPublished: trust?.status === 'published',
    salesMembers,
    members,
    committeeMembers,
  };
}

export async function getOnboarding(ctx: RequestContext) {
  requirePermission(ctx, 'onboarding:read');
  return ctx.db.run(async (tx) => {
    const [facts, stored] = await inSequence([onboardingFacts(tx), tx.onboardingStep.findMany()]);
    const result = evaluateOnboarding(
      facts,
      new Map(stored.map((s) => [s.stepKey, s.completedBy])),
    );
    for (const key of result.newlyAuto) {
      await tx.onboardingStep.upsert({
        where: { organizationId_stepKey: { organizationId: ctx.organization.id, stepKey: key } },
        update: {},
        create: { organizationId: ctx.organization.id, stepKey: key, completedBy: 'auto' },
      });
    }
    return result;
  });
}

export async function completeOnboardingStep(ctx: RequestContext, stepKey: string) {
  requirePermission(ctx, 'sgsi:write');
  if (!ONBOARDING_STEPS.some((s) => s.key === stepKey)) throw new DomainError('not_found');
  return ctx.db.run(async (tx) => {
    const s = await tx.onboardingStep.upsert({
      where: { organizationId_stepKey: { organizationId: ctx.organization.id, stepKey } },
      update: {},
      create: { organizationId: ctx.organization.id, stepKey, completedBy: 'manual' },
    });
    await audit(tx, ctx, {
      action: 'onboarding.step_completed',
      entityType: 'OnboardingStep',
      entityId: s.id,
      after: { stepKey },
    });
    return s;
  });
}

// ── Centro de mando ──────────────────────────────────────────────────────

/**
 * Resumen para el Centro de mando. Reutiliza los mismos servicios que
 * Implementación y Cumplimiento para que los porcentajes siempre coincidan.
 */
export async function getCommandCenter(ctx: RequestContext) {
  requirePermission(ctx, 'commandCenter:read');
  const compliance = await getComplianceOverview(ctx);
  return ctx.db.run(async (tx) => {
    const now = new Date();
    const [
      activities,
      docs,
      tasks,
      assets,
      risks,
      grants,
      people,
      members,
      frameworks,
      domains,
      devices,
      settings,
    ] = await inSequence([
      tx.orgActivity.findMany({ select: { state: true, disabled: true } }),
      tx.document.findMany({
        where: { deletedAt: null },
        select: { approvedAt: true, expiresAt: true },
      }),
      tx.task.findMany({
        where: { deletedAt: null, status: 'pending' },
        select: { category: true, dueDate: true, status: true, priority: true },
      }),
      tx.asset.findMany({
        where: { deletedAt: null },
        select: { classification: true, criticality: true, ownerPersonId: true },
      }),
      tx.risk.findMany({
        where: { deletedAt: null },
        select: {
          ownerPersonId: true,
          inherentImpact: true,
          inherentProbability: true,
          treatment: true,
          residualImpact: true,
          residualProbability: true,
          _count: { select: { controls: true } },
        },
      }),
      tx.accessGrant.findMany({
        select: {
          id: true,
          revokedAt: true,
          evidenceUrl: true,
          evidenceFileId: true,
          revocationEvidenceUrl: true,
          revocationEvidenceFileId: true,
          person: { select: { status: true } },
        },
      }),
      tx.person.groupBy({ by: ['status'], _count: true }),
      tx.membership.count({ where: { status: 'active' } }),
      // Por ahora solo se muestra la norma principal (ISO/IEC 27001); las demás quedan ocultas.
      tx.orgFramework.findMany({
        where: { frameworkVersion: { framework: { isPrimary: true } } },
        include: { frameworkVersion: { include: { framework: true } } },
      }),
      tx.monitoredDomain.count(),
      tx.device.count(),
      tx.organizationSettings.findFirst(),
    ]);
    const cfg = parseRiskMatrixConfig(settings?.riskMatrixConfig);
    const docStatus = { draft: 0, approved: 0, expiring: 0, expired: 0 };
    for (const d of docs) docStatus[documentStatus(d, now)] += 1;
    const byCategory = new Map<string, number>();
    for (const t of tasks) byCategory.set(t.category, (byCategory.get(t.category) ?? 0) + 1);
    const accessWithIssues = grants.filter(
      (g) =>
        accessIssues({
          id: g.id,
          personStatus: g.person.status,
          revokedAt: g.revokedAt,
          hasGrantEvidence: Boolean(g.evidenceUrl || g.evidenceFileId),
          hasRevocationEvidence: Boolean(g.revocationEvidenceUrl || g.revocationEvidenceFileId),
        }).length > 0,
    ).length;
    const residual = risks.map((r) =>
      riskLevel(safeScore(r.residualImpact, r.residualProbability, cfg), cfg),
    );
    // Una fila por norma (las variantes PCI se agrupan en la norma).
    const fwRows = new Map<string, { key: string; name: string; status: string }>();
    for (const f of frameworks) {
      const fw = f.frameworkVersion.framework;
      const prev = fwRows.get(fw.key);
      if (!prev || f.status !== 'locked')
        fwRows.set(fw.key, { key: fw.key, name: fw.displayName, status: f.status });
    }
    return {
      compliance: { controls: compliance.controlsScore, clauses: compliance.clausesScore },
      frameworks: [...fwRows.values()],
      implementation: activityProgress(
        activities.map((a) => ({ state: a.state as ActivityState, disabled: a.disabled })),
      ),
      documents: docStatus,
      tasks: {
        pending: tasks.length,
        overdue: tasks.filter((t) => isOverdue(t, now)).length,
        urgent: tasks.filter((t) => t.priority === 'very_high' || t.priority === 'high').length,
        byCategory: Object.fromEntries(byCategory),
      },
      matrices: {
        assets: {
          total: assets.length,
          incomplete: assets.filter((a) => assetGaps(a).length > 0).length,
        },
        risks: {
          total: risks.length,
          incomplete: risks.filter(
            (r) => riskGaps({ ...r, controlCount: r._count.controls }).length > 0,
          ).length,
          highResidual: residual.filter((l) => l === 'high' || l === 'critical').length,
        },
        access: { total: grants.filter((g) => !g.revokedAt).length, withIssues: accessWithIssues },
      },
      team: {
        members,
        activeStaff: people.find((p) => p.status === 'active')?._count ?? 0,
        inactiveStaff: people.find((p) => p.status === 'inactive')?._count ?? 0,
      },
      attackSurface: { domains, devices },
    };
  });
}

// ── Empresa ──────────────────────────────────────────────────────────────

export const companySchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  timezone: z.string().refine(isValidTimeZone, 'Zona horaria inválida').optional(),
  logoFileId: z.string().min(1).nullable().optional(),
});

export async function getCompany(ctx: RequestContext) {
  requirePermission(ctx, 'organization:read');
  return ctx.db.run(async (tx) => {
    const [org, committee, people] = await inSequence([
      tx.organization.findUniqueOrThrow({ where: { id: ctx.organization.id } }),
      tx.securityCommitteeMember.findMany({
        orderBy: { createdAt: 'asc' },
        include: {
          person: { select: { firstName: true, lastName: true, email: true, status: true } },
        },
      }),
      tx.person.findMany({ where: { status: 'active' }, orderBy: { lastName: 'asc' } }),
    ]);
    return { org, committee, people };
  });
}

export async function updateCompany(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'organization:update');
  const input = companySchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const before = await tx.organization.findUniqueOrThrow({ where: { id: ctx.organization.id } });
    if (input.logoFileId) {
      const f = await tx.file.findUnique({ where: { id: input.logoFileId } });
      if (!f || !f.mimeType.startsWith('image/'))
        throw new DomainError('validation', 'logo_must_be_image');
    }
    const org = await tx.organization.update({ where: { id: ctx.organization.id }, data: input });
    await audit(tx, ctx, {
      action: 'organization.updated',
      entityType: 'Organization',
      entityId: org.id,
      before: { name: before.name, timezone: before.timezone, logoFileId: before.logoFileId },
      after: { name: org.name, timezone: org.timezone, logoFileId: org.logoFileId },
    });
    return org;
  });
}

/** Guarda el archivo del logo (ya almacenado) y lo asigna a la organización. */
export async function setCompanyLogo(
  ctx: RequestContext,
  file: {
    storageKey: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
  },
) {
  requirePermission(ctx, 'organization:update');
  if (!file.mimeType.startsWith('image/'))
    throw new DomainError('validation', 'logo_must_be_image');
  const stored = await ctx.db.run((tx) =>
    tx.file.create({
      data: { organizationId: ctx.organization.id, ...file, uploadedById: ctx.user.id },
    }),
  );
  return updateCompany(ctx, { logoFileId: stored.id });
}

export async function getLogoFile(ctx: RequestContext) {
  requirePermission(ctx, 'organization:read');
  return ctx.db.run(async (tx) => {
    const org = await tx.organization.findUniqueOrThrow({ where: { id: ctx.organization.id } });
    if (!org.logoFileId) return null;
    return tx.file.findUnique({ where: { id: org.logoFileId } });
  });
}

export const committeeSchema = z.object({
  personId: z.string().min(1),
  roleInCommittee: z.string().trim().min(2).max(80),
});

export async function addCommitteeMember(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'organization:update');
  const input = committeeSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const p = await tx.person.findUnique({ where: { id: input.personId } });
    if (!p || p.status !== 'active') throw new DomainError('validation', 'person_not_found');
    const m = await tx.securityCommitteeMember.upsert({
      where: {
        organizationId_personId: { organizationId: ctx.organization.id, personId: input.personId },
      },
      update: { roleInCommittee: input.roleInCommittee },
      create: { organizationId: ctx.organization.id, ...input },
    });
    await audit(tx, ctx, {
      action: 'committee.member_saved',
      entityType: 'SecurityCommitteeMember',
      entityId: m.id,
      after: m,
    });
    return m;
  });
}

export async function removeCommitteeMember(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'organization:update');
  return ctx.db.run(async (tx) => {
    const before = await tx.securityCommitteeMember.findUnique({ where: { id } });
    if (!before) throw new DomainError('not_found');
    await tx.securityCommitteeMember.delete({ where: { id } });
    await audit(tx, ctx, {
      action: 'committee.member_removed',
      entityType: 'SecurityCommitteeMember',
      entityId: id,
      before,
    });
  });
}

// ── Plan ─────────────────────────────────────────────────────────────────

export async function getPlanOverview(ctx: RequestContext) {
  requirePermission(ctx, 'organization:read');
  return ctx.db.run(async (tx) => {
    const [org, frameworks, domains, integrations, leads] = await inSequence([
      tx.organization.findUniqueOrThrow({
        where: { id: ctx.organization.id },
        include: { plan: true },
      }),
      // Por ahora solo se muestra la norma principal (ISO/IEC 27001); las demás quedan ocultas.
      tx.orgFramework.findMany({
        where: { frameworkVersion: { framework: { isPrimary: true } } },
        include: { frameworkVersion: { include: { framework: true } } },
      }),
      tx.monitoredDomain.count(),
      tx.integration.count(),
      tx.lead.findMany({ select: { frameworkId: true } }),
    ]);
    const settings = await tx.organizationSettings.findFirst();
    const byFw = new Map<
      string,
      {
        id: string;
        key: string;
        name: string;
        status: string;
        versions: string[];
        requested: boolean;
      }
    >();
    for (const f of frameworks) {
      const fw = f.frameworkVersion.framework;
      const row = byFw.get(fw.key) ?? {
        id: fw.id,
        key: fw.key,
        name: fw.displayName,
        status: f.status,
        versions: [],
        requested: leads.some((l) => l.frameworkId === fw.id),
      };
      if (f.status !== 'locked') row.status = f.status;
      const v = f.frameworkVersion.variant
        ? `${f.frameworkVersion.version} ${f.frameworkVersion.variant}`
        : f.frameworkVersion.version;
      row.versions.push(v);
      byFw.set(fw.key, row);
    }
    return {
      plan: org.plan,
      limits: {
        domains: { used: domains, max: settings?.maxDomainsOverride ?? org.plan?.maxDomains ?? 1 },
        integrations: { used: integrations, max: org.plan?.maxIntegrations ?? 3 },
      },
      frameworks: [...byFw.values()],
    };
  });
}

export const contactSchema = z.object({
  frameworkId: z.string().min(1).optional().nullable(),
  message: z.string().trim().max(2000).optional().nullable(),
});

/** «Contáctanos»: registra el interés en otra norma o en ampliar el plan. */
export async function requestFramework(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'organization:read');
  const input = contactSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    if (input.frameworkId) {
      const fw = await tx.framework.findUnique({ where: { id: input.frameworkId } });
      if (!fw) throw new DomainError('not_found');
    }
    const lead = await tx.lead.create({
      data: {
        organizationId: ctx.organization.id,
        frameworkId: input.frameworkId ?? null,
        contactName: ctx.user.name ?? ctx.user.email,
        contactEmail: ctx.user.email,
        message: input.message ?? null,
      },
    });
    await audit(tx, ctx, {
      action: 'lead.created',
      entityType: 'Lead',
      entityId: lead.id,
      after: { frameworkId: lead.frameworkId },
    });
    await emitEvent(tx, ctx, 'lead.created', { leadId: lead.id });
    return lead;
  });
}
