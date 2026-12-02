/**
 * Fase 7: Capacitaciones, Incidentes y Pentesting (vista con sesión).
 * La experiencia pública de la capacitación (`/t/:token`) está en `training-public.ts`.
 */
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { TenantDb, TenantTx } from '@atalaya/db';
import type { RequestContext } from '../context';
import { requirePermission } from '../context';
import { audit, emitEvent, type AuditActor } from '../audit';
import { DomainError } from '../lib/errors';
import { inSequence } from '../lib/sequence';
import { optionalDateInput } from '../lib/input';
import {
  cvssSeverity,
  INCIDENT_FLOW,
  isCvssVector,
  parseQuizText,
  planIncidentTransition,
  type IncidentStatus,
} from '../operations/rules';
import { hashShareToken } from './trust';

export const TRAINING_ASSIGNED_EVENT = 'training.assigned';

const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'] as const;

async function nextIncidentCode(tx: TenantTx, organizationId: string, now = new Date()) {
  const year = now.getUTCFullYear();
  const seq = await tx.orgSequence.upsert({
    where: { organizationId_name_year: { organizationId, name: 'INC', year } },
    update: { value: { increment: 1 } },
    create: { organizationId, name: 'INC', year, value: 1 },
  });
  return `INC${seq.value}-${year}`;
}

async function changed(tx: TenantTx, organizationId: string, source: string) {
  // Alimenta el recálculo de cumplimiento y la sincronización de tareas (worker con debounce).
  await tx.domainEvent.create({
    data: { organizationId, type: 'register.changed', payload: { matrix: source } },
  });
}

// ── Capacitaciones ───────────────────────────────────────────────────────

export async function listTrainings(ctx: RequestContext) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run(async (tx) => {
    const [trainings, campaigns, departments] = await inSequence([
      // Incluye el catálogo global (organizationId null), legible por RLS.
      tx.training.findMany({
        orderBy: [{ organizationId: 'asc' }, { title: 'asc' }],
        include: { _count: { select: { questions: true } } },
      }),
      tx.trainingCampaign.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          training: { select: { title: true } },
          assignments: { select: { status: true } },
        },
      }),
      tx.department.findMany({ orderBy: { name: 'asc' } }),
    ]);
    return { trainings, campaigns, departments };
  });
}

export const trainingSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(500).optional().nullable(),
  content: z.string().trim().max(20_000).optional().nullable(),
  videoUrl: z.preprocess(
    (v) => (v === '' ? null : v),
    z
      .url()
      .refine((u) => /^https:\/\//i.test(u), 'Solo enlaces https')
      .nullable()
      .optional(),
  ),
  passingScore: z.coerce.number().int().min(50).max(100).default(80),
  questions: z
    .array(
      z.object({
        question: z.string().trim().min(5).max(400),
        options: z.array(z.string().trim().min(1).max(200)).min(2).max(6),
        correctIndex: z.number().int().min(0),
      }),
    )
    .min(1)
    .max(30)
    .refine(
      (qs) => qs.every((q) => q.correctIndex < q.options.length),
      'Respuesta correcta fuera de rango',
    ),
});

export async function createTraining(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  // El formulario envía el cuestionario como texto plano (`quizText`).
  const body = { ...((raw ?? {}) as Record<string, unknown>) };
  if (typeof body.quizText === 'string') {
    const parsed = parseQuizText(body.quizText);
    if (parsed.errors.length > 0) throw new DomainError('validation', parsed.errors[0]!);
    body.questions = parsed.questions;
  }
  const input = trainingSchema.parse(body);
  if (!input.content && !input.videoUrl)
    throw new DomainError('validation', 'training_needs_content');
  return ctx.db.run(async (tx) => {
    const t = await tx.training.create({
      data: {
        organizationId: ctx.organization.id,
        title: input.title,
        description: input.description ?? null,
        contentType: input.videoUrl ? 'video' : 'text',
        content: input.content ?? null,
        videoUrl: input.videoUrl ?? null,
        passingScore: input.passingScore,
      },
    });
    for (const [i, q] of input.questions.entries()) {
      await tx.quizQuestion.create({
        data: {
          organizationId: ctx.organization.id,
          trainingId: t.id,
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          sortOrder: i,
        },
      });
    }
    await audit(tx, ctx, {
      action: 'training.created',
      entityType: 'Training',
      entityId: t.id,
      after: { title: t.title, questions: input.questions.length },
    });
    return t;
  });
}

export const RECURRENCES = ['quarterly', 'semiannual', 'annual'] as const;
export type Recurrence = (typeof RECURRENCES)[number];
export const RECURRENCE_MONTHS: Record<Recurrence, number> = {
  quarterly: 3,
  semiannual: 6,
  annual: 12,
};

export const trainingCampaignSchema = z.object({
  trainingId: z.string().min(1),
  name: z.string().trim().min(3).max(120),
  dueAt: optionalDateInput,
  /** Vacío = todo el personal activo. */
  departmentIds: z.array(z.string().min(1)).max(50).optional(),
  personIds: z.array(z.string().min(1)).max(2000).optional(),
  /** Se relanza sola cada N meses (a quienes estén activos en ese momento). */
  recurrence: z
    .enum(RECURRENCES)
    .nullish()
    .or(z.literal('').transform(() => null)),
});
type CampaignInput = z.infer<typeof trainingCampaignSchema>;

interface StoredRecurrence {
  every: Recurrence;
  departmentIds?: string[];
  personIds?: string[];
}
export function parseRecurrence(raw: string | null): StoredRecurrence | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as StoredRecurrence;
    return RECURRENCES.includes(v.every) ? v : null;
  } catch {
    return RECURRENCES.includes(raw as Recurrence) ? { every: raw as Recurrence } : null;
  }
}

/**
 * Lanza una campaña: una asignación por persona activa en alcance, cada una con un
 * enlace único (token con hash) que se envía por correo (evento en el outbox).
 * La usa la web (con usuario) y el job de recurrencia (sistema).
 */
export async function launchCampaignIn(
  tx: TenantTx,
  actor: AuditActor,
  organizationName: string,
  input: CampaignInput,
  at?: Date,
) {
  const training = await tx.training.findFirst({
    where: { id: input.trainingId },
    include: { _count: { select: { questions: true } } },
  });
  if (!training) throw new DomainError('not_found');
  if (training._count.questions === 0)
    throw new DomainError('validation', 'training_needs_questions');
  const people = await tx.person.findMany({
    where: {
      status: 'active',
      ...(input.personIds?.length ? { id: { in: input.personIds } } : {}),
      ...(input.departmentIds?.length ? { departmentId: { in: input.departmentIds } } : {}),
    },
  });
  if (people.length === 0) throw new DomainError('validation', 'no_people_in_scope');
  const recurrence: StoredRecurrence | null = input.recurrence
    ? {
        every: input.recurrence,
        ...(input.departmentIds?.length ? { departmentIds: input.departmentIds } : {}),
        ...(input.personIds?.length ? { personIds: input.personIds } : {}),
      }
    : null;
  const campaign = await tx.trainingCampaign.create({
    data: {
      organizationId: actor.organization.id,
      trainingId: training.id,
      name: input.name,
      dueAt: input.dueAt ?? null,
      recurrence: recurrence ? JSON.stringify(recurrence) : null,
      ...(at ? { createdAt: at } : {}),
    },
  });
  for (const p of people) {
    const token = randomBytes(24).toString('base64url');
    const a = await tx.trainingAssignment.create({
      data: {
        organizationId: actor.organization.id,
        campaignId: campaign.id,
        personId: p.id,
        tokenHash: hashShareToken(token),
        status: 'pending',
      },
    });
    // El token en claro viaja solo en el outbox y el worker lo borra tras enviar (D-13).
    await emitEvent(tx, actor, TRAINING_ASSIGNED_EVENT, {
      assignmentId: a.id,
      email: p.email,
      personName: `${p.firstName} ${p.lastName}`,
      trainingTitle: training.title,
      organizationName,
      dueAt: input.dueAt?.toISOString().slice(0, 10) ?? null,
      token,
    });
  }
  await audit(tx, actor, {
    action: 'training.campaign_launched',
    entityType: 'TrainingCampaign',
    entityId: campaign.id,
    after: { name: input.name, people: people.length, recurrence: input.recurrence ?? null },
  });
  await changed(tx, actor.organization.id, 'trainings');
  return { campaign, assigned: people.length };
}

export async function launchTrainingCampaign(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = trainingCampaignSchema.parse(raw);
  return ctx.db.run((tx) => launchCampaignIn(tx, ctx, ctx.organization.name, input));
}

const addMonths = (d: Date, n: number) => {
  const r = new Date(d);
  r.setUTCMonth(r.getUTCMonth() + n);
  return r;
};

/**
 * Job diario (por organización): relanza las campañas recurrentes que cumplieron
 * su periodo. La anterior deja de ser recurrente (la nueva hereda la recurrencia),
 * así cada periodo se lanza una sola vez aunque el job corra varias veces.
 */
export async function relaunchRecurringCampaigns(
  db: TenantDb,
  organizationId: string,
  now = new Date(),
) {
  return db.run(async (tx) => {
    const org = await tx.organization.findFirst({ select: { name: true } });
    const rows = await tx.trainingCampaign.findMany({ where: { recurrence: { not: null } } });
    let launched = 0;
    for (const c of rows) {
      const rec = parseRecurrence(c.recurrence);
      if (!rec || addMonths(c.createdAt, RECURRENCE_MONTHS[rec.every]) > now) continue;
      // Reserva el periodo antes de lanzar (idempotencia ante ejecuciones concurrentes).
      const claimed = await tx.trainingCampaign.updateMany({
        where: { id: c.id, recurrence: c.recurrence },
        data: { recurrence: null },
      });
      if (claimed.count === 0) continue;
      const dueOffset = c.dueAt ? c.dueAt.getTime() - c.createdAt.getTime() : null;
      const period = now.toISOString().slice(0, 7);
      try {
        await launchCampaignIn(
          tx,
          { organization: { id: organizationId } } as AuditActor,
          org?.name ?? '',
          {
            trainingId: c.trainingId,
            name: `${c.name.replace(/ \(\d{4}-\d{2}\)$/, '')} (${period})`,
            dueAt: dueOffset !== null ? new Date(now.getTime() + dueOffset) : null,
            departmentIds: rec.departmentIds,
            personIds: rec.personIds,
            recurrence: rec.every,
          },
          now,
        );
        launched++;
      } catch (e) {
        // Sin personas en alcance o capacitación borrada: se deja de repetir.
        if (!(e instanceof DomainError)) throw e;
      }
    }
    return { launched };
  });
}

export async function getTrainingCampaign(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run(async (tx) => {
    const c = await tx.trainingCampaign.findUnique({
      where: { id },
      include: {
        training: { select: { title: true, passingScore: true } },
        assignments: {
          orderBy: { createdAt: 'asc' },
          include: { person: { select: { firstName: true, lastName: true, email: true } } },
        },
      },
    });
    if (!c) throw new DomainError('not_found');
    return c;
  });
}

/** Reenvía el enlace a una asignación pendiente (genera un token nuevo; el anterior deja de servir). */
export async function resendTrainingLink(ctx: RequestContext, assignmentId: string) {
  requirePermission(ctx, 'sgsi:write');
  return ctx.db.run(async (tx) => {
    const a = await tx.trainingAssignment.findUnique({
      where: { id: assignmentId },
      include: { person: true, campaign: { include: { training: true } } },
    });
    if (!a) throw new DomainError('not_found');
    if (a.status === 'passed') throw new DomainError('conflict', 'already_passed');
    const token = randomBytes(24).toString('base64url');
    await tx.trainingAssignment.update({
      where: { id: a.id },
      data: { tokenHash: hashShareToken(token), remindersSent: { increment: 1 } },
    });
    await emitEvent(tx, ctx, TRAINING_ASSIGNED_EVENT, {
      assignmentId: a.id,
      email: a.person.email,
      personName: `${a.person.firstName} ${a.person.lastName}`,
      trainingTitle: a.campaign.training.title,
      organizationName: ctx.organization.name,
      dueAt: a.campaign.dueAt?.toISOString().slice(0, 10) ?? null,
      token,
    });
    await audit(tx, ctx, {
      action: 'training.link_resent',
      entityType: 'TrainingAssignment',
      entityId: a.id,
    });
  });
}

// ── Incidentes ───────────────────────────────────────────────────────────

export const incidentSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(5000).optional().nullable(),
  detectedAt: z.preprocess(
    (v) => (v === '' || v == null ? undefined : v),
    z.coerce.date().optional(),
  ),
  severity: z.enum(SEVERITIES),
  category: z.string().trim().max(80).optional().nullable(),
  ownerMembershipId: z.preprocess(
    (v) => (v === '' ? null : v),
    z.string().min(1).nullable().optional(),
  ),
  assetIds: z.array(z.string().min(1)).max(100).optional(),
});

export async function listIncidents(ctx: RequestContext) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run((tx) =>
    tx.incident.findMany({
      orderBy: [{ status: 'asc' }, { detectedAt: 'desc' }],
      include: {
        owner: { select: { user: { select: { name: true, email: true } } } },
        assets: { select: { asset: { select: { code: true, name: true } } } },
      },
    }),
  );
}

export async function getIncident(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run(async (tx) => {
    const i = await tx.incident.findUnique({
      where: { id },
      include: {
        owner: { select: { id: true, user: { select: { name: true, email: true } } } },
        assets: { select: { asset: { select: { id: true, code: true, name: true } } } },
        events: { orderBy: { at: 'desc' } },
      },
    });
    if (!i) throw new DomainError('not_found');
    return i;
  });
}

async function writeIncidentAssets(
  tx: TenantTx,
  organizationId: string,
  incidentId: string,
  assetIds?: string[],
) {
  if (!assetIds) return;
  const assets = await tx.asset.findMany({
    where: { id: { in: assetIds }, deletedAt: null },
    select: { id: true },
  });
  if (assets.length !== new Set(assetIds).size)
    throw new DomainError('validation', 'asset_not_found');
  await tx.incidentAsset.deleteMany({ where: { incidentId } });
  for (const a of assets)
    await tx.incidentAsset.create({ data: { organizationId, incidentId, assetId: a.id } });
}

/** Alta de incidente (manual o por ingesta). `actorUserId` null = sistema. */
export async function createIncidentIn(
  db: TenantDb,
  organizationId: string,
  raw: unknown,
  source: string,
  actorUserId: string | null,
) {
  const { assetIds, ...input } = incidentSchema.parse(raw);
  return db.run(async (tx) => {
    if (input.ownerMembershipId) {
      const m = await tx.membership.findUnique({ where: { id: input.ownerMembershipId } });
      if (!m || m.status !== 'active') throw new DomainError('validation', 'assignee_invalid');
    }
    const code = await nextIncidentCode(tx, organizationId);
    const inc = await tx.incident.create({
      data: { organizationId, code, ...input, detectedAt: input.detectedAt ?? new Date(), source },
    });
    await writeIncidentAssets(tx, organizationId, inc.id, assetIds);
    await tx.incidentEvent.create({
      data: {
        organizationId,
        incidentId: inc.id,
        actorUserId,
        action: 'created',
        note: source === 'manual' ? null : `Origen: ${source}`,
      },
    });
    await tx.auditLog.create({
      data: {
        organizationId,
        actorUserId,
        actorType: actorUserId ? 'user' : 'system',
        action: 'incident.created',
        entityType: 'Incident',
        entityId: inc.id,
        after: { code, title: inc.title, severity: inc.severity, source },
      },
    });
    await tx.domainEvent.create({
      data: {
        organizationId,
        type: 'incident.created',
        payload: { incidentId: inc.id, severity: inc.severity },
      },
    });
    await changed(tx, organizationId, 'incidents');
    return inc;
  });
}

export async function createIncident(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  return createIncidentIn(ctx.db, ctx.organization.id, raw, 'manual', ctx.user.id);
}

export async function updateIncident(ctx: RequestContext, id: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const { assetIds, ...input } = incidentSchema
    .partial()
    .extend({ lessonsLearned: z.string().trim().max(5000).optional().nullable() })
    .parse(raw);
  return ctx.db.run(async (tx) => {
    const before = await tx.incident.findUnique({ where: { id } });
    if (!before) throw new DomainError('not_found');
    const inc = await tx.incident.update({ where: { id }, data: input });
    await writeIncidentAssets(tx, ctx.organization.id, id, assetIds);
    await audit(tx, ctx, {
      action: 'incident.updated',
      entityType: 'Incident',
      entityId: id,
      before,
      after: inc,
    });
    await changed(tx, ctx.organization.id, 'incidents');
    return inc;
  });
}

export const incidentTransitionSchema = z.object({
  to: z.enum(INCIDENT_FLOW),
  note: z.string().trim().max(2000).optional().nullable(),
  lessonsLearned: z.string().trim().max(5000).optional().nullable(),
});

/** Avanza la línea de tiempo (Detectado → … → Cerrado). Cerrar exige lecciones aprendidas. */
export async function transitionIncident(ctx: RequestContext, id: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = incidentTransitionSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const inc = await tx.incident.findUnique({ where: { id } });
    if (!inc) throw new DomainError('not_found');
    const lessons = input.lessonsLearned ?? inc.lessonsLearned;
    const plan = planIncidentTransition(inc.status as IncidentStatus, input.to, lessons);
    if (!plan.ok) throw new DomainError('conflict', plan.reason, { reason: plan.reason });
    const updated = await tx.incident.update({
      where: { id },
      data: {
        status: input.to,
        ...(input.lessonsLearned ? { lessonsLearned: input.lessonsLearned } : {}),
      },
    });
    await tx.incidentEvent.create({
      data: {
        organizationId: ctx.organization.id,
        incidentId: id,
        actorUserId: ctx.user.id,
        action: `status:${input.to}`,
        note: input.note ?? null,
      },
    });
    await audit(tx, ctx, {
      action: 'incident.transitioned',
      entityType: 'Incident',
      entityId: id,
      before: { status: inc.status },
      after: { status: input.to },
    });
    await changed(tx, ctx.organization.id, 'incidents');
    return updated;
  });
}

export async function addIncidentNote(ctx: RequestContext, id: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const { note } = z.object({ note: z.string().trim().min(2).max(2000) }).parse(raw);
  return ctx.db.run(async (tx) => {
    const inc = await tx.incident.findUnique({ where: { id } });
    if (!inc) throw new DomainError('not_found');
    return tx.incidentEvent.create({
      data: {
        organizationId: ctx.organization.id,
        incidentId: id,
        actorUserId: ctx.user.id,
        action: 'note',
        note,
      },
    });
  });
}

export const incidentIngestSchema = z.object({
  incidents: z
    .array(
      incidentSchema.pick({
        title: true,
        description: true,
        severity: true,
        category: true,
        detectedAt: true,
      }),
    )
    .min(1)
    .max(100),
});

/** Ingesta de incidentes desde un SIEM/EDR (token `incidents`). */
export async function ingestIncidents(db: TenantDb, organizationId: string, raw: unknown) {
  const { incidents } = incidentIngestSchema.parse(raw);
  const codes: string[] = [];
  for (const i of incidents)
    codes.push((await createIncidentIn(db, organizationId, i, 'ingest', null)).code);
  return { created: codes.length, codes };
}

// ── Pentesting ───────────────────────────────────────────────────────────

export const pentestProjectSchema = z.object({
  name: z.string().trim().min(3).max(160),
  scope: z.string().trim().max(2000).optional().nullable(),
  provider: z.string().trim().max(120).optional().nullable(),
  startDate: optionalDateInput,
  endDate: optionalDateInput,
  status: z.enum(['planned', 'in_progress', 'reported', 'closed']).optional(),
});

export async function listPentests(ctx: RequestContext) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run((tx) =>
    tx.pentestProject.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        findings: {
          orderBy: [{ cvssScore: 'desc' }, { createdAt: 'asc' }],
          include: { asset: { select: { code: true, name: true } } },
        },
      },
    }),
  );
}

export async function createPentest(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = pentestProjectSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const p = await tx.pentestProject.create({
      data: { organizationId: ctx.organization.id, ...input },
    });
    await audit(tx, ctx, {
      action: 'pentest.created',
      entityType: 'PentestProject',
      entityId: p.id,
      after: p,
    });
    await changed(tx, ctx.organization.id, 'pentest');
    return p;
  });
}

export async function updatePentest(ctx: RequestContext, id: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = pentestProjectSchema.partial().parse(raw);
  return ctx.db.run(async (tx) => {
    const before = await tx.pentestProject.findUnique({ where: { id } });
    if (!before) throw new DomainError('not_found');
    const p = await tx.pentestProject.update({ where: { id }, data: input });
    await audit(tx, ctx, {
      action: 'pentest.updated',
      entityType: 'PentestProject',
      entityId: id,
      before,
      after: p,
    });
    await changed(tx, ctx.organization.id, 'pentest');
    return p;
  });
}

/** Asocia el informe (archivo ya almacenado) al proyecto. */
export async function setPentestReport(
  ctx: RequestContext,
  id: string,
  file: {
    storageKey: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
  },
) {
  requirePermission(ctx, 'sgsi:write');
  return ctx.db.run(async (tx) => {
    const p = await tx.pentestProject.findUnique({ where: { id } });
    if (!p) throw new DomainError('not_found');
    const f = await tx.file.create({
      data: { organizationId: ctx.organization.id, ...file, uploadedById: ctx.user.id },
    });
    await tx.pentestProject.update({
      where: { id },
      data: { reportFileId: f.id, status: p.status === 'closed' ? 'closed' : 'reported' },
    });
    await audit(tx, ctx, {
      action: 'pentest.report_uploaded',
      entityType: 'PentestProject',
      entityId: id,
      after: { fileName: file.fileName },
    });
    await changed(tx, ctx.organization.id, 'pentest');
  });
}

export async function getPentestReportFile(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run(async (tx) => {
    const p = await tx.pentestProject.findUnique({ where: { id } });
    if (!p?.reportFileId) throw new DomainError('not_found');
    return tx.file.findUniqueOrThrow({ where: { id: p.reportFileId } });
  });
}

export const findingSchema = z
  .object({
    title: z.string().trim().min(3).max(200),
    cvssScore: z.preprocess(
      (v) => (v === '' ? null : v),
      z.coerce.number().min(0).max(10).nullable().optional(),
    ),
    cvssVector: z.preprocess(
      (v) => (v === '' ? null : v),
      z.string().trim().max(200).nullable().optional(),
    ),
    severity: z.preprocess((v) => (v === '' ? null : v), z.enum(SEVERITIES).nullable().optional()),
    assetId: z.preprocess((v) => (v === '' ? null : v), z.string().min(1).nullable().optional()),
    description: z.string().trim().max(5000).optional().nullable(),
    recommendation: z.string().trim().max(5000).optional().nullable(),
  })
  .refine((f) => !f.cvssVector || isCvssVector(f.cvssVector), {
    message: 'Vector CVSS inválido',
    path: ['cvssVector'],
  })
  .refine((f) => f.cvssScore != null || f.severity != null, {
    message: 'Indica el puntaje CVSS o la severidad',
    path: ['cvssScore'],
  });

export async function addFinding(ctx: RequestContext, projectId: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = findingSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const p = await tx.pentestProject.findUnique({ where: { id: projectId } });
    if (!p) throw new DomainError('not_found');
    if (
      input.assetId &&
      !(await tx.asset.findFirst({ where: { id: input.assetId, deletedAt: null } }))
    ) {
      throw new DomainError('validation', 'asset_not_found');
    }
    // El puntaje CVSS manda sobre la severidad declarada.
    const severity = input.cvssScore != null ? cvssSeverity(input.cvssScore) : input.severity!;
    const f = await tx.pentestFinding.create({
      data: {
        organizationId: ctx.organization.id,
        projectId,
        title: input.title,
        cvssScore: input.cvssScore ?? null,
        cvssVector: input.cvssVector ?? null,
        severity,
        assetId: input.assetId ?? null,
        description: input.description ?? null,
        recommendation: input.recommendation ?? null,
      },
    });
    await audit(tx, ctx, {
      action: 'pentest.finding_added',
      entityType: 'PentestFinding',
      entityId: f.id,
      after: { title: f.title, severity },
    });
    await changed(tx, ctx.organization.id, 'pentest');
    return f;
  });
}

export async function setFindingStatus(ctx: RequestContext, id: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const { status } = z
    .object({
      status: z.enum([
        'open',
        'in_remediation',
        'fixed',
        'retest_passed',
        'retest_failed',
        'accepted',
      ]),
    })
    .parse(raw);
  return ctx.db.run(async (tx) => {
    const f = await tx.pentestFinding.findUnique({ where: { id } });
    if (!f) throw new DomainError('not_found');
    const updated = await tx.pentestFinding.update({
      where: { id },
      data: { remediationStatus: status },
    });
    await audit(tx, ctx, {
      action: 'pentest.finding_status',
      entityType: 'PentestFinding',
      entityId: id,
      before: { status: f.remediationStatus },
      after: { status },
    });
    await changed(tx, ctx.organization.id, 'pentest');
    return updated;
  });
}
