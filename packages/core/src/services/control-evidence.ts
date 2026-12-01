/**
 * Evidencias por control (D-38): la organización carga capturas, archivos y
 * descripciones para cada control, a partir de sugerencias del catálogo o libres.
 * Al aprobarse, pueden cumplir una evidencia requerida del control.
 */
import { z } from 'zod';
import { SUGGESTED_EVIDENCES } from '@atalaya/catalog';
import type { TenantTx } from '@atalaya/db';
import type { RequestContext } from '../context';
import { requirePermission } from '../context';
import { audit } from '../audit';
import { DomainError } from '../lib/errors';
import { inSequence } from '../lib/sequence';
import { optionalDateInput } from '../lib/input';
import type { StoredFile } from './documents';

/** Clave estable de una sugerencia: "8.24#1". */
export const suggestionKey = (controlCode: string, index: number) => `${controlCode}#${index}`;

export function suggestionsFor(requirementCode: string) {
  const code = requirementCode.replace(/^A\./, '');
  return (SUGGESTED_EVIDENCES[code] ?? []).map((title, i) => ({
    key: suggestionKey(code, i),
    title,
  }));
}

async function changed(tx: TenantTx, organizationId: string) {
  await tx.domainEvent.create({
    data: { organizationId, type: 'register.changed', payload: { matrix: 'control_evidence' } },
  });
}

/** Detalle de un control: evidencias requeridas con su estado, sugerencias y lo cargado. */
export async function getControlEvidence(ctx: RequestContext, requirementId: string) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run(async (tx) => {
    const req = await tx.requirement.findUnique({
      where: { id: requirementId },
      select: {
        id: true,
        code: true,
        title: true,
        kind: true,
        evidences: {
          orderBy: { code: 'asc' },
          select: { id: true, code: true, title: true, sourceType: true, derivada: true },
        },
      },
    });
    if (!req || (req.kind !== 'control' && req.kind !== 'clause'))
      throw new DomainError('not_found');
    const [links, uploads, status] = await inSequence([
      tx.evidenceLink.findMany({
        where: { evidenceRequirementId: { in: req.evidences.map((e) => e.id) } },
      }),
      tx.controlEvidence.findMany({
        where: { requirementId, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        include: {
          files: {
            include: {
              file: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true } },
            },
          },
        },
      }),
      tx.controlStatus.findFirst({ where: { requirementId } }),
    ]);
    const used = new Set(uploads.map((u) => u.suggestionKey).filter(Boolean));
    return {
      requirement: { id: req.id, code: req.code, title: req.title, kind: req.kind },
      status: status?.status ?? 'non_compliant',
      evidences: req.evidences.map((e) => ({
        ...e,
        status: links.find((l) => l.evidenceRequirementId === e.id)?.status ?? 'missing',
      })),
      suggestions: suggestionsFor(req.code).map((s) => ({ ...s, used: used.has(s.key) })),
      uploads,
    };
  });
}

export const controlEvidenceSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(4000).optional().nullable(),
  suggestionKey: z.preprocess(
    (v) => (v === '' ? null : v),
    z.string().max(20).nullable().optional(),
  ),
  evidenceRequirementId: z.preprocess(
    (v) => (v === '' ? null : v),
    z.string().min(1).nullable().optional(),
  ),
  validUntil: optionalDateInput,
});

async function assertEvidenceOfControl(
  tx: TenantTx,
  requirementId: string,
  evidenceRequirementId: string | null | undefined,
) {
  if (!evidenceRequirementId) return;
  const ev = await tx.evidenceRequirement.findUnique({ where: { id: evidenceRequirementId } });
  if (!ev || ev.requirementId !== requirementId)
    throw new DomainError('validation', 'evidence_not_of_control');
}

export async function createControlEvidence(
  ctx: RequestContext,
  requirementId: string,
  raw: unknown,
) {
  requirePermission(ctx, 'sgsi:write');
  const input = controlEvidenceSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const req = await tx.requirement.findUnique({ where: { id: requirementId } });
    if (!req || (req.kind !== 'control' && req.kind !== 'clause'))
      throw new DomainError('not_found');
    await assertEvidenceOfControl(tx, requirementId, input.evidenceRequirementId);
    if (
      input.suggestionKey &&
      !suggestionsFor(req.code).some((s) => s.key === input.suggestionKey)
    ) {
      throw new DomainError('validation', 'suggestion_not_found');
    }
    const ev = await tx.controlEvidence.create({
      data: {
        organizationId: ctx.organization.id,
        requirementId,
        title: input.title,
        description: input.description ?? null,
        suggestionKey: input.suggestionKey ?? null,
        evidenceRequirementId: input.evidenceRequirementId ?? null,
        validUntil: input.validUntil ?? null,
        createdById: ctx.user.id,
      },
    });
    await audit(tx, ctx, {
      action: 'control_evidence.created',
      entityType: 'ControlEvidence',
      entityId: ev.id,
      after: { requirement: req.code, title: ev.title },
    });
    return ev;
  });
}

export async function updateControlEvidence(ctx: RequestContext, id: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = controlEvidenceSchema.partial().parse(raw);
  return ctx.db.run(async (tx) => {
    const before = await tx.controlEvidence.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw new DomainError('not_found');
    await assertEvidenceOfControl(tx, before.requirementId, input.evidenceRequirementId);
    // Cambiar el contenido de una evidencia aprobada la devuelve a borrador.
    const contentChanged =
      input.title !== undefined ||
      input.description !== undefined ||
      input.evidenceRequirementId !== undefined;
    const ev = await tx.controlEvidence.update({
      where: { id },
      data: {
        ...input,
        ...(contentChanged && before.status === 'approved'
          ? { status: 'draft', approvedAt: null, approvedById: null }
          : {}),
      },
    });
    await audit(tx, ctx, {
      action: 'control_evidence.updated',
      entityType: 'ControlEvidence',
      entityId: id,
      before,
      after: ev,
    });
    await changed(tx, ctx.organization.id);
    return ev;
  });
}

/** Adjunta un archivo ya almacenado (captura, PDF…). Vuelve a borrador si estaba aprobada. */
export async function addControlEvidenceFile(ctx: RequestContext, id: string, file: StoredFile) {
  requirePermission(ctx, 'sgsi:write');
  return ctx.db.run(async (tx) => {
    const ev = await tx.controlEvidence.findFirst({ where: { id, deletedAt: null } });
    if (!ev) throw new DomainError('not_found');
    if ((await tx.controlEvidenceFile.count({ where: { controlEvidenceId: id } })) >= 20) {
      throw new DomainError('validation', 'too_many_files');
    }
    const f = await tx.file.create({
      data: { organizationId: ctx.organization.id, ...file, uploadedById: ctx.user.id },
    });
    await tx.controlEvidenceFile.create({
      data: { organizationId: ctx.organization.id, controlEvidenceId: id, fileId: f.id },
    });
    if (ev.status === 'approved') {
      await tx.controlEvidence.update({
        where: { id },
        data: { status: 'draft', approvedAt: null, approvedById: null },
      });
      await changed(tx, ctx.organization.id);
    }
    await audit(tx, ctx, {
      action: 'control_evidence.file_added',
      entityType: 'ControlEvidence',
      entityId: id,
      after: { fileName: file.fileName },
    });
    return f;
  });
}

export async function removeControlEvidenceFile(ctx: RequestContext, id: string, fileId: string) {
  requirePermission(ctx, 'sgsi:write');
  return ctx.db.run(async (tx) => {
    const link = await tx.controlEvidenceFile.findFirst({
      where: { controlEvidenceId: id, fileId },
    });
    if (!link) throw new DomainError('not_found');
    await tx.controlEvidenceFile.delete({ where: { id: link.id } });
    await audit(tx, ctx, {
      action: 'control_evidence.file_removed',
      entityType: 'ControlEvidence',
      entityId: id,
      before: { fileId },
    });
  });
}

/**
 * Aprobar exige al menos un archivo o una descripción, y la toma de decisión de
 * quien aprueba documentos (owner/admin). Al aprobar cuenta para el cumplimiento.
 */
export async function setControlEvidenceApproval(ctx: RequestContext, id: string, raw: unknown) {
  requirePermission(ctx, 'activities:approve');
  const { approved } = z.object({ approved: z.boolean() }).parse(raw);
  return ctx.db.run(async (tx) => {
    const ev = await tx.controlEvidence.findFirst({
      where: { id, deletedAt: null },
      include: { _count: { select: { files: true } } },
    });
    if (!ev) throw new DomainError('not_found');
    if (approved && ev._count.files === 0 && !ev.description)
      throw new DomainError('validation', 'evidence_empty');
    const updated = await tx.controlEvidence.update({
      where: { id },
      data: approved
        ? { status: 'approved', approvedAt: new Date(), approvedById: ctx.user.id }
        : { status: 'draft', approvedAt: null, approvedById: null },
    });
    await audit(tx, ctx, {
      action: approved ? 'control_evidence.approved' : 'control_evidence.unapproved',
      entityType: 'ControlEvidence',
      entityId: id,
    });
    await changed(tx, ctx.organization.id);
    return updated;
  });
}

export async function deleteControlEvidence(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'sgsi:write');
  return ctx.db.run(async (tx) => {
    const ev = await tx.controlEvidence.findFirst({ where: { id, deletedAt: null } });
    if (!ev) throw new DomainError('not_found');
    await tx.controlEvidence.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(tx, ctx, {
      action: 'control_evidence.deleted',
      entityType: 'ControlEvidence',
      entityId: id,
      before: ev,
    });
    await changed(tx, ctx.organization.id);
  });
}

/** Archivo de una evidencia (para descargar o mostrar la captura). */
export async function getControlEvidenceFile(ctx: RequestContext, id: string, fileId: string) {
  requirePermission(ctx, 'audit:read');
  return ctx.db.run(async (tx) => {
    const link = await tx.controlEvidenceFile.findFirst({
      where: { controlEvidenceId: id, fileId },
      include: { file: true },
    });
    if (!link) throw new DomainError('not_found');
    return link.file;
  });
}
