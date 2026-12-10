import { z } from 'zod';
import type { TenantTx } from '@atalaya/db';
import type { RequestContext } from '../context';
import { requirePermission } from '../context';
import { audit, emitEvent } from '../audit';
import { DomainError } from '../lib/errors';
import {
  addMonthsUtc,
  computeExpiry,
  DEFAULT_REVIEW_PERIOD_MONTHS,
  documentStatus,
  nextVersionLabel,
} from '../documents/lifecycle';

/** Archivo ya guardado en el almacenamiento (S3/MinIO) por la capa web. */
export const storedFileSchema = z.object({
  storageKey: z.string().min(1).max(512),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().min(1).max(255),
  sizeBytes: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});
export type StoredFile = z.infer<typeof storedFileSchema>;

export const createDocumentSchema = z.object({
  kind: z.enum(['policy', 'evidence', 'custom']).default('custom'),
  name: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  reviewPeriodMonths: z.number().int().min(1).max(60).default(DEFAULT_REVIEW_PERIOD_MONTHS),
  requirementIds: z.array(z.string().min(1)).max(200).default([]),
});

export async function listDocuments(ctx: RequestContext) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run((tx) =>
    tx.document.findMany({
      where: { deletedAt: null },
      orderBy: [{ status: 'desc' }, { name: 'asc' }],
      include: {
        currentVersion: { select: { versionLabel: true, createdAt: true } },
        owner: { select: { user: { select: { name: true, email: true } } } },
        orgActivity: { select: { id: true, activityTemplate: { select: { title: true } } } },
        requirements: { select: { requirement: { select: { code: true } } } },
      },
    }),
  );
}

export async function getDocument(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run(async (tx) => {
    const doc = await tx.document.findFirst({
      where: { id, deletedAt: null },
      include: {
        versions: { orderBy: { createdAt: 'desc' }, include: { file: true } },
        reviews: { orderBy: { createdAt: 'desc' } },
        requirements: {
          include: { requirement: { select: { code: true, title: true, kind: true } } },
        },
        orgActivity: { select: { id: true, activityTemplate: { select: { title: true } } } },
      },
    });
    if (!doc) throw new DomainError('not_found');
    return doc;
  });
}

export async function createDocument(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = createDocumentSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const doc = await tx.document.create({
      data: {
        organizationId: ctx.organization.id,
        kind: input.kind,
        name: input.name,
        description: input.description ?? null,
        reviewPeriodMonths: input.reviewPeriodMonths,
        ownerMembershipId: ctx.membership.id,
      },
    });
    for (const requirementId of input.requirementIds) {
      await tx.documentRequirement.create({
        data: { organizationId: ctx.organization.id, documentId: doc.id, requirementId },
      });
    }
    await audit(tx, ctx, {
      action: 'document.created',
      entityType: 'Document',
      entityId: doc.id,
      after: doc,
    });
    return doc;
  });
}

/** Crea el registro File + DocumentVersion y la marca como versión actual. */
export async function addVersion(
  tx: TenantTx,
  ctx: RequestContext,
  documentId: string,
  file: StoredFile,
  opts: { major?: boolean; approve?: boolean; now?: Date } = {},
) {
  const doc = await tx.document.findFirst({
    where: { id: documentId, deletedAt: null },
    include: { currentVersion: true },
  });
  if (!doc) throw new DomainError('not_found');
  const now = opts.now ?? new Date();
  const stored = await tx.file.create({
    data: { organizationId: ctx.organization.id, ...file, uploadedById: ctx.user.id },
  });
  const version = await tx.documentVersion.create({
    data: {
      organizationId: ctx.organization.id,
      documentId,
      versionLabel: nextVersionLabel(doc.currentVersion?.versionLabel, opts.major),
      fileId: stored.id,
      uploadedById: ctx.user.id,
      ...(opts.approve ? { approvedAt: now, approvedById: ctx.user.id } : {}),
    },
  });
  const approval = opts.approve
    ? { approvedAt: now, expiresAt: computeExpiry(now, doc.reviewPeriodMonths) }
    : { approvedAt: null, expiresAt: null };
  const updated = await tx.document.update({
    where: { id: documentId },
    data: { currentVersionId: version.id, ...approval, status: documentStatus(approval, now) },
  });
  return { document: updated, version, before: doc };
}

/** "Actualizar documentación": sube una nueva versión (queda en borrador hasta aprobarla). */
export async function uploadDocumentVersion(
  ctx: RequestContext,
  documentId: string,
  rawFile: unknown,
  opts: { major?: boolean } = {},
) {
  requirePermission(ctx, 'sgsi:write');
  const file = storedFileSchema.parse(rawFile);
  return ctx.db.run(async (tx) => {
    const { document, version, before } = await addVersion(tx, ctx, documentId, file, opts);
    await audit(tx, ctx, {
      action: 'document.version_uploaded',
      entityType: 'Document',
      entityId: documentId,
      before: { version: before.currentVersion?.versionLabel, status: before.status },
      after: { version: version.versionLabel, status: document.status },
    });
    await emitEvent(tx, ctx, 'document.version_uploaded', { documentId, versionId: version.id });
    return { document, version };
  });
}

/** Aprueba la versión actual y fija el vencimiento según la periodicidad de revisión. */
export async function approveDocument(ctx: RequestContext, documentId: string, now = new Date()) {
  requirePermission(ctx, 'activities:approve');
  return ctx.db.run(async (tx) => {
    const doc = await tx.document.findFirst({ where: { id: documentId, deletedAt: null } });
    if (!doc) throw new DomainError('not_found');
    if (!doc.currentVersionId)
      throw new DomainError('validation', 'El documento no tiene versiones');
    await tx.documentVersion.update({
      where: { id: doc.currentVersionId },
      data: { approvedAt: now, approvedById: ctx.user.id },
    });
    const expiresAt = computeExpiry(now, doc.reviewPeriodMonths);
    const updated = await tx.document.update({
      where: { id: documentId },
      data: {
        approvedAt: now,
        expiresAt,
        status: documentStatus({ approvedAt: now, expiresAt }, now),
      },
    });
    await audit(tx, ctx, {
      action: 'document.approved',
      entityType: 'Document',
      entityId: documentId,
      before: { status: doc.status, expiresAt: doc.expiresAt },
      after: { status: updated.status, expiresAt },
    });
    await emitEvent(tx, ctx, 'document.approved', { documentId });
    return updated;
  });
}

export const maintainSchema = z.object({ note: z.string().trim().max(1000).optional().nullable() });

/**
 * "Mantener documentación": declara que la versión vigente sigue siendo válida y
 * renueva el vencimiento desde hoy. Solo para documentos aprobados.
 */
export async function maintainDocument(
  ctx: RequestContext,
  documentId: string,
  raw: unknown,
  now = new Date(),
) {
  requirePermission(ctx, 'sgsi:write');
  const { note } = maintainSchema.parse(raw ?? {});
  return ctx.db.run(async (tx) => {
    const doc = await tx.document.findFirst({ where: { id: documentId, deletedAt: null } });
    if (!doc) throw new DomainError('not_found');
    if (!doc.approvedAt) {
      throw new DomainError('validation', 'Solo se puede mantener un documento aprobado');
    }
    const newExpiresAt = computeExpiry(now, doc.reviewPeriodMonths);
    await tx.documentReview.create({
      data: {
        organizationId: ctx.organization.id,
        documentId,
        reviewedById: ctx.user.id,
        note: note ?? null,
        newExpiresAt,
      },
    });
    const updated = await tx.document.update({
      where: { id: documentId },
      data: {
        expiresAt: newExpiresAt,
        status: documentStatus({ approvedAt: doc.approvedAt, expiresAt: newExpiresAt }, now),
      },
    });
    await audit(tx, ctx, {
      action: 'document.maintained',
      entityType: 'Document',
      entityId: documentId,
      before: { expiresAt: doc.expiresAt, status: doc.status },
      after: { expiresAt: newExpiresAt, status: updated.status, note },
    });
    await emitEvent(tx, ctx, 'document.maintained', { documentId });
    return updated;
  });
}

/** Períodos de revisión ofrecidos en la interfaz (meses). */
export const REVIEW_PERIOD_OPTIONS = [3, 6, 12, 24, 36] as const;

export const reviewPeriodSchema = z.object({
  reviewPeriodMonths: z.coerce.number().int().min(1).max(60),
});

/**
 * Cambia cada cuánto se revisa un documento. Si está aprobado, el vencimiento se
 * recalcula desde la última aprobación o revisión (no desde hoy), para no regalar
 * ni quitar vigencia al cambiar el período.
 */
export async function setDocumentReviewPeriod(
  ctx: RequestContext,
  documentId: string,
  raw: unknown,
  now = new Date(),
) {
  requirePermission(ctx, 'sgsi:write');
  const { reviewPeriodMonths } = reviewPeriodSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const doc = await tx.document.findFirst({ where: { id: documentId, deletedAt: null } });
    if (!doc) throw new DomainError('not_found');
    let expiresAt = doc.expiresAt;
    if (doc.approvedAt) {
      const lastRenewal = doc.expiresAt
        ? addMonthsUtc(doc.expiresAt, -doc.reviewPeriodMonths)
        : doc.approvedAt;
      expiresAt = computeExpiry(lastRenewal, reviewPeriodMonths);
    }
    const updated = await tx.document.update({
      where: { id: documentId },
      data: {
        reviewPeriodMonths,
        expiresAt,
        status: documentStatus({ approvedAt: doc.approvedAt, expiresAt }, now),
      },
    });
    await audit(tx, ctx, {
      action: 'document.review_period_changed',
      entityType: 'Document',
      entityId: documentId,
      before: { reviewPeriodMonths: doc.reviewPeriodMonths, expiresAt: doc.expiresAt },
      after: { reviewPeriodMonths, expiresAt },
    });
    if (updated.status !== doc.status)
      await emitEvent(tx, ctx, 'document.status_changed', {
        documentId,
        from: doc.status,
        to: updated.status,
      });
    return updated;
  });
}
