import { z } from 'zod';
import { createXlsx } from '../lib/xlsx';
import { inSequence } from '../lib/sequence';
import { PRIMARY_FRAMEWORK_KEY } from '@atalaya/catalog';
import type { TenantDb, TenantTx } from '@atalaya/db';
import type { RequestContext } from '../context';
import { requirePermission } from '../context';
import { audit, emitEvent } from '../audit';
import { DomainError } from '../lib/errors';
import { accessIssues, assetGaps, matrixComplete, riskGaps } from '../registers/rules';
import { aggregateCheck } from '../monitoring/checks';
import { isFindingOpen, TRAINING_REQUIRED_RATIO, TRAINING_VALID_MONTHS } from '../operations/rules';
import {
  complianceScore,
  emptyFacts,
  evaluateControl,
  type ControlStatusValue,
  type EvidenceRequirementInput,
} from '../compliance/engine';

export const COMPLIANCE_EVENTS = [
  'activity.transitioned',
  'document.approved',
  'document.version_uploaded',
  'document.maintained',
  'document.status_changed',
  'control.applicability_changed',
  'register.changed',
  'person.terminated',
  'monitoring.checked',
] as const;

/** Una revisión de accesos cuenta como vigente durante 4 meses (trimestral + margen). */
export const ACCESS_REVIEW_VALID_DAYS = 120;

/** Versión publicada de la norma principal (la NMX). */
export async function primaryFrameworkVersionId(tx: TenantTx): Promise<string> {
  const v = await tx.frameworkVersion.findFirst({
    where: { framework: { key: PRIMARY_FRAMEWORK_KEY }, variant: '' },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  if (!v) throw new DomainError('not_found', 'Catálogo NMX no cargado (ejecuta pnpm db:setup)');
  return v.id;
}

/**
 * Recalcula evidencias y estado de controles/cláusulas de la organización.
 * Idempotente: se usa tras cada evento relevante y en el recálculo nocturno.
 */
export async function recomputeCompliance(db: TenantDb, organizationId: string, now = new Date()) {
  return db.run(async (tx) => {
    const fvId = await primaryFrameworkVersionId(tx);
    const [requirements, applicability, docLinks] = await inSequence([
      tx.requirement.findMany({
        where: { frameworkVersionId: fvId, kind: { in: ['clause', 'control'] } },
        select: {
          id: true,
          evidences: {
            select: {
              id: true,
              code: true,
              requirementId: true,
              sourceType: true,
              sourceKey: true,
            },
          },
        },
      }),
      tx.controlApplicability.findMany({ select: { requirementId: true, applicable: true } }),
      tx.documentRequirement.findMany({
        where: { evidenceRequirementId: { not: null }, document: { deletedAt: null } },
        select: {
          evidenceRequirementId: true,
          document: { select: { id: true, approvedAt: true, expiresAt: true } },
        },
      }),
    ]);

    const facts = emptyFacts();
    for (const l of docLinks) {
      const list = facts.documentsByEvidence.get(l.evidenceRequirementId!) ?? [];
      list.push(l.document);
      facts.documentsByEvidence.set(l.evidenceRequirementId!, list);
    }
    await loadMatrixFacts(tx, facts, now);
    await loadCheckFacts(tx, facts);
    await loadOperationalFacts(tx, facts, now);
    await loadUploadedEvidenceFacts(tx, facts);
    const applicable = new Map(applicability.map((a) => [a.requirementId, a.applicable]));

    const results = requirements.map((r) =>
      evaluateControl(
        r.id,
        applicableEvidences(r.evidences as EvidenceRequirementInput[], facts),
        facts,
        {
          applicable: applicable.get(r.id) ?? true,
          now,
        },
      ),
    );

    const sourceTypes = new Map(
      requirements.flatMap((r) => r.evidences.map((e) => [e.id, e.sourceType] as const)),
    );
    for (const r of results) {
      await tx.controlStatus.upsert({
        where: { organizationId_requirementId: { organizationId, requirementId: r.requirementId } },
        update: { status: r.status, evidencesMet: r.met, evidencesTotal: r.total, computedAt: now },
        create: {
          organizationId,
          requirementId: r.requirementId,
          status: r.status,
          evidencesMet: r.met,
          evidencesTotal: r.total,
          computedAt: now,
        },
      });
      for (const e of r.evidences) {
        // Un enlace por evidencia y fuente; sourceId null representa "sin fuente".
        await tx.evidenceLink.deleteMany({
          where: { evidenceRequirementId: e.evidenceRequirementId },
        });
        await tx.evidenceLink.create({
          data: {
            organizationId,
            evidenceRequirementId: e.evidenceRequirementId,
            sourceType: sourceTypes.get(e.evidenceRequirementId) ?? 'document',
            sourceId: e.sourceId,
            status: e.status,
            validUntil: e.validUntil,
            evaluatedAt: now,
          },
        });
      }
    }
    return { evaluated: results.length };
  });
}

/** Capacitaciones (90 % del personal activo con una aprobada en 12 meses), incidentes y pentesting. */
async function loadOperationalFacts(tx: TenantTx, facts: ReturnType<typeof emptyFacts>, now: Date) {
  const since = new Date(now.getTime() - TRAINING_VALID_MONTHS * 30.44 * 86_400_000);
  const [active, trained, incidents, findings, pentests] = await inSequence([
    tx.person.count({ where: { status: 'active' } }),
    tx.trainingAssignment.findMany({
      where: { status: 'passed', completedAt: { gte: since }, person: { status: 'active' } },
      select: { personId: true },
      distinct: ['personId'],
    }),
    tx.incident.findMany({
      select: { status: true, ownerMembershipId: true, lessonsLearned: true },
    }),
    tx.pentestFinding.findMany({ select: { severity: true, remediationStatus: true } }),
    tx.pentestProject.findMany({ select: { status: true, endDate: true, updatedAt: true } }),
  ]);
  if (active > 0) {
    facts.trainings.set('training:awareness', {
      completed: trained.length,
      inScope: active,
      requiredRatio: TRAINING_REQUIRED_RATIO,
    });
  }
  if (incidents.length > 0) {
    facts.matrices.set(
      'matrix:incidents.managed',
      incidents.every((i) => i.ownerMembershipId !== null),
    );
    const closed = incidents.filter((i) => i.status === 'closed');
    if (closed.length > 0) {
      facts.matrices.set(
        'matrix:incidents.lessons',
        closed.every((i) => (i.lessonsLearned?.trim().length ?? 0) >= 10),
      );
    }
  }
  if (pentests.length > 0) {
    facts.matrices.set(
      'matrix:pentest.no_critical_open',
      !findings.some(
        (f) =>
          (f.severity === 'critical' || f.severity === 'high') &&
          isFindingOpen(f.remediationStatus),
      ),
    );
    facts.matrices.set(
      'matrix:pentest.recent',
      pentests.some(
        (p) =>
          (p.status === 'reported' || p.status === 'closed') &&
          (p.endDate ?? p.updatedAt).getTime() >= since.getTime(),
      ),
    );
  }
}

/** Evidencias cargadas por control, aprobadas y asociadas a una evidencia requerida (D-38). */
/**
 * Las evidencias de chequeos automáticos solo cuentan si esa fuente está en uso
 * (hay al menos un resultado del chequeo): no se exige conectar proveedores que la
 * organización no usa (D-40). Una evidencia cargada y aprobada para el chequeo sí
 * cuenta aunque la fuente no esté conectada.
 */
export function applicableEvidences(
  evidences: readonly EvidenceRequirementInput[],
  facts: ReturnType<typeof emptyFacts>,
): EvidenceRequirementInput[] {
  return evidences.filter(
    (e) =>
      e.sourceType !== 'check' ||
      (e.sourceKey !== null && facts.checks.has(e.sourceKey)) ||
      facts.manual.has(e.id),
  );
}

async function loadUploadedEvidenceFacts(tx: TenantTx, facts: ReturnType<typeof emptyFacts>) {
  const rows = await tx.controlEvidence.findMany({
    where: {
      status: 'approved',
      deletedAt: null,
      evidenceRequirementId: { not: null },
      approvedAt: { not: null },
    },
    select: { evidenceRequirementId: true, approvedAt: true, validUntil: true },
  });
  for (const r of rows) {
    const prev = facts.manual.get(r.evidenceRequirementId!);
    // Gana la de vencimiento más lejano (sin vencimiento = la mejor).
    const better =
      !prev ||
      (prev.validUntil !== null && (r.validUntil === null || r.validUntil > prev.validUntil));
    if (better)
      facts.manual.set(r.evidenceRequirementId!, {
        approvedAt: r.approvedAt!,
        validUntil: r.validUntil,
      });
  }
}

async function loadCheckFacts(tx: TenantTx, facts: ReturnType<typeof emptyFacts>) {
  const rows = await tx.checkResult.findMany({ select: { checkKey: true, status: true } });
  const byKey = new Map<string, ('pass' | 'fail' | 'error')[]>();
  for (const r of rows) byKey.set(r.checkKey, [...(byKey.get(r.checkKey) ?? []), r.status]);
  for (const [key, statuses] of byKey) {
    const agg = aggregateCheck(statuses);
    if (agg) facts.checks.set(`check:${key}`, agg);
  }
}

async function loadMatrixFacts(tx: TenantTx, facts: ReturnType<typeof emptyFacts>, now: Date) {
  const [assets, risks, grants, campaigns] = await inSequence([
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
    tx.accessReviewCampaign.findMany({ select: { status: true, updatedAt: true } }),
  ]);
  const set = (key: string, v: boolean | undefined) => {
    if (v !== undefined) facts.matrices.set(key, v);
  };
  set('matrix:assets.complete', matrixComplete(assets, assetGaps));
  set(
    'matrix:risks.complete',
    matrixComplete(risks, (r) => riskGaps({ ...r, controlCount: r._count.controls })),
  );
  set(
    'matrix:access.complete',
    matrixComplete(grants, (g) =>
      accessIssues({
        id: g.id,
        personStatus: g.person.status,
        revokedAt: g.revokedAt,
        hasGrantEvidence: Boolean(g.evidenceUrl || g.evidenceFileId),
        hasRevocationEvidence: Boolean(g.revocationEvidenceUrl || g.revocationEvidenceFileId),
      }),
    ),
  );
  if (campaigns.length > 0) {
    const limit = now.getTime() - ACCESS_REVIEW_VALID_DAYS * 86_400_000;
    facts.matrices.set(
      'matrix:access.reviewed',
      campaigns.some((c) => c.status === 'closed' && c.updatedAt.getTime() >= limit),
    );
  }
}

type Node = {
  id: string;
  code: string;
  title: string;
  kind: string;
  parentId: string | null;
  status: ControlStatusValue;
  evidencesMet: number;
  evidencesTotal: number;
  applicable: boolean;
  justification: string | null;
  implementationStatus: 'planned' | 'implemented';
};

/** Estado por norma, cláusula/tema y control para la pantalla de Cumplimiento. */
export async function getComplianceOverview(ctx: RequestContext) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run(async (tx) => {
    const fvId = await primaryFrameworkVersionId(tx);
    const [reqs, statuses, soa] = await inSequence([
      tx.requirement.findMany({
        where: { frameworkVersionId: fvId },
        orderBy: { sortOrder: 'asc' },
        select: { id: true, code: true, title: true, kind: true, parentId: true },
      }),
      tx.controlStatus.findMany(),
      tx.controlApplicability.findMany(),
    ]);
    const st = new Map(statuses.map((s) => [s.requirementId, s]));
    const ap = new Map(soa.map((a) => [a.requirementId, a]));
    const nodes: Node[] = reqs.map((r) => {
      const s = st.get(r.id);
      const a = ap.get(r.id);
      return {
        ...r,
        status: a && !a.applicable ? 'not_applicable' : (s?.status ?? 'non_compliant'),
        evidencesMet: s?.evidencesMet ?? 0,
        evidencesTotal: s?.evidencesTotal ?? 0,
        applicable: a?.applicable ?? true,
        justification: a?.justification ?? null,
        implementationStatus: a?.implementationStatus ?? 'planned',
      };
    });
    const children = (id: string) => nodes.filter((n) => n.parentId === id);
    const descendants = (id: string): Node[] =>
      children(id).flatMap((c) => [c, ...descendants(c.id)]);

    const groups = nodes
      .filter((n) => n.kind === 'section' || n.kind === 'theme')
      .map((g) => {
        const items = descendants(g.id).filter((n) => n.kind === 'clause' || n.kind === 'control');
        // Cláusulas: solo hojas (los títulos intermedios no tienen evidencias propias).
        const scored =
          g.kind === 'section'
            ? items.filter((n) => !nodes.some((o) => o.parentId === n.id))
            : items;
        return { ...g, items, score: complianceScore(scored.map((n) => n.status)) };
      });
    const controls = nodes.filter((n) => n.kind === 'control');
    const clauseLeaves = nodes.filter(
      (n) => n.kind === 'clause' && !nodes.some((o) => o.parentId === n.id),
    );
    return {
      controlsScore: complianceScore(controls.map((n) => n.status)),
      clausesScore: complianceScore(clauseLeaves.map((n) => n.status)),
      sections: groups.filter((g) => g.kind === 'section'),
      themes: groups.filter((g) => g.kind === 'theme'),
    };
  });
}

export const applicabilitySchema = z
  .object({
    applicable: z.boolean(),
    justification: z.string().trim().max(2000).optional().nullable(),
    implementationStatus: z.enum(['planned', 'implemented']).optional(),
  })
  .refine((v) => v.applicable || (v.justification?.length ?? 0) >= 10, {
    message: 'Justifica la exclusión (mínimo 10 caracteres)',
    path: ['justification'],
  });

/** Declaración de Aplicabilidad: marcar un control como aplicable o excluido. */
export async function setControlApplicability(
  ctx: RequestContext,
  requirementId: string,
  raw: unknown,
) {
  requirePermission(ctx, 'sgsi:write');
  const input = applicabilitySchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const req = await tx.requirement.findUnique({ where: { id: requirementId } });
    if (!req || req.kind !== 'control') throw new DomainError('not_found');
    const before = await tx.controlApplicability.findUnique({
      where: {
        organizationId_requirementId: { organizationId: ctx.organization.id, requirementId },
      },
    });
    const data = {
      applicable: input.applicable,
      justification: input.justification ?? null,
      implementationStatus: input.implementationStatus ?? before?.implementationStatus ?? 'planned',
    };
    const after = await tx.controlApplicability.upsert({
      where: {
        organizationId_requirementId: { organizationId: ctx.organization.id, requirementId },
      },
      update: data,
      create: { organizationId: ctx.organization.id, requirementId, ...data },
    });
    await audit(tx, ctx, {
      action: 'control.applicability_changed',
      entityType: 'Requirement',
      entityId: requirementId,
      before,
      after,
    });
    await emitEvent(tx, ctx, 'control.applicability_changed', { requirementId });
    return after;
  });
}

const IMPL_LABEL: Record<string, string> = {
  planned: 'Planificado',
  in_progress: 'En curso',
  implemented: 'Implementado',
  not_applicable: 'No aplica',
};
const STATUS_LABEL: Record<string, string> = {
  compliant: 'Cumple',
  partial: 'Parcial',
  non_compliant: 'No cumple',
  not_applicable: 'No aplica',
};

/**
 * Declaración de Aplicabilidad (SoA) en XLSX: los 93 controles del Anexo A con
 * aplicabilidad, justificación, estado de implementación y de cumplimiento.
 */
export async function exportSoaXlsx(ctx: RequestContext) {
  const ov = await getComplianceOverview(ctx);
  const header = [
    'Control',
    'Título',
    'Tema',
    '¿Aplica?',
    'Justificación',
    'Implementación',
    'Cumplimiento',
    'Evidencias',
  ];
  const rows = ov.themes.flatMap((t) =>
    t.items.map((c) => [
      c.code,
      c.title,
      t.title,
      c.applicable ? 'Sí' : 'No',
      c.justification ?? '',
      IMPL_LABEL[c.implementationStatus] ?? c.implementationStatus,
      STATUS_LABEL[c.status] ?? c.status,
      `${c.evidencesMet}/${c.evidencesTotal}`,
    ]),
  );
  const info = [
    ['Organización', ctx.organization.name],
    ['Generado', new Date().toISOString().slice(0, 10)],
    ['Controles', rows.length],
    ['Aplicables', rows.filter((r) => r[3] === 'Sí').length],
    ['Puntaje de controles', `${ov.controlsScore}%`],
  ];
  return createXlsx([
    {
      name: 'Declaración de Aplicabilidad',
      rows: [header, ...rows],
      widths: [10, 50, 22, 9, 50, 15, 13, 11],
    },
    { name: 'Resumen', rows: [['Campo', 'Valor'], ...info], widths: [24, 40] },
  ]);
}
