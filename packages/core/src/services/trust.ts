/**
 * Fase 6: editor del Reporte de cumplimiento (Trust Center) y enlaces compartidos.
 * La vista pública está en `trust-public.ts`.
 */
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { TenantTx } from '@atalaya/db';
import type { RequestContext } from '../context';
import { requirePermission } from '../context';
import { audit, emitEvent } from '../audit';
import { DomainError } from '../lib/errors';
import { inSequence } from '../lib/sequence';

export const hashShareToken = (token: string) => createHash('sha256').update(token).digest('hex');

const VISIBILITY = ['private', 'public', 'on_request', 'nda'] as const;

async function ensureReport(tx: TenantTx, ctx: RequestContext) {
  const existing = await tx.trustReport.findFirst();
  if (existing) return existing;
  const org = await tx.organization.findUniqueOrThrow({ where: { id: ctx.organization.id } });
  return tx.trustReport.create({
    data: {
      organizationId: ctx.organization.id,
      slug: org.slug,
      companyProfile: { name: org.name },
    },
  });
}

export async function getTrustEditor(ctx: RequestContext) {
  requirePermission(ctx, 'trustReport:read');
  return ctx.db.run(async (tx) => {
    const report = await ensureReport(tx, ctx);
    const [frameworks, orgFrameworks, documents, approvedDocs, categories, faqs, links] =
      await inSequence([
        tx.trustReportFramework.findMany({ select: { orgFrameworkId: true } }),
        tx.orgFramework.findMany({
          where: {
            status: { not: 'locked' },
            frameworkVersion: { framework: { isPrimary: true } },
          },
          include: { frameworkVersion: { include: { framework: true } } },
        }),
        tx.trustReportDocument.findMany({ select: { documentId: true, visibility: true } }),
        tx.document.findMany({
          where: { deletedAt: null, approvedAt: { not: null } },
          select: { id: true, name: true, status: true },
          orderBy: { name: 'asc' },
        }),
        tx.trustCategory.findMany({
          orderBy: { sortOrder: 'asc' },
          include: { items: { orderBy: { sortOrder: 'asc' } } },
        }),
        tx.trustFaq.findMany({ orderBy: { sortOrder: 'asc' } }),
        tx.shareLink.findMany({
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            name: true,
            recipients: true,
            expiresAt: true,
            revokedAt: true,
            viewCount: true,
            createdAt: true,
          },
        }),
      ]);
    return {
      report,
      profile: report.companyProfile as {
        name?: string;
        description?: string;
        website?: string;
        contactEmail?: string;
      },
      frameworks: orgFrameworks.map((f) => ({
        orgFrameworkId: f.id,
        name: f.frameworkVersion.framework.displayName,
        variant: f.frameworkVersion.variant,
        included: frameworks.some((x) => x.orgFrameworkId === f.id),
      })),
      documents: approvedDocs.map((d) => ({
        ...d,
        visibility: documents.find((x) => x.documentId === d.id)?.visibility ?? null,
      })),
      categories,
      faqs,
      links,
    };
  });
}

const optionalUrl = z.preprocess(
  (v) => (v === '' ? null : v),
  z
    .url()
    .refine((u) => /^https?:\/\//i.test(u), 'Solo enlaces http(s)')
    .nullable()
    .optional(),
);

export const trustProfileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).optional().nullable(),
  website: optionalUrl,
  contactEmail: z.preprocess((v) => (v === '' ? null : v), z.email().nullable().optional()),
  /** NDA propio (vacío = texto por defecto). Cambiarlo invalida formularios abiertos. */
  ndaText: z.string().trim().max(20_000).optional().nullable(),
});

export async function updateTrustProfile(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'trustReport:edit');
  const profile = trustProfileSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const r = await ensureReport(tx, ctx);
    const updated = await tx.trustReport.update({
      where: { id: r.id },
      data: { companyProfile: profile },
    });
    await audit(tx, ctx, {
      action: 'trust.profile_updated',
      entityType: 'TrustReport',
      entityId: r.id,
      before: r.companyProfile,
      after: profile,
    });
    return updated;
  });
}

export async function setTrustFramework(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'trustReport:edit');
  const { orgFrameworkId, included } = z
    .object({ orgFrameworkId: z.string().min(1), included: z.boolean() })
    .parse(raw);
  return ctx.db.run(async (tx) => {
    const r = await ensureReport(tx, ctx);
    const of = await tx.orgFramework.findUnique({ where: { id: orgFrameworkId } });
    if (!of || of.status === 'locked')
      throw new DomainError('validation', 'framework_not_contracted');
    if (included) {
      await tx.trustReportFramework.upsert({
        where: { trustReportId_orgFrameworkId: { trustReportId: r.id, orgFrameworkId } },
        update: {},
        create: { organizationId: ctx.organization.id, trustReportId: r.id, orgFrameworkId },
      });
    } else {
      await tx.trustReportFramework.deleteMany({ where: { trustReportId: r.id, orgFrameworkId } });
    }
    await audit(tx, ctx, {
      action: 'trust.framework_set',
      entityType: 'TrustReport',
      entityId: r.id,
      after: { orgFrameworkId, included },
    });
  });
}

/** Visibilidad de un documento aprobado en el reporte; `private` lo quita. */
export async function setTrustDocument(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'trustReport:edit');
  const { documentId, visibility } = z
    .object({ documentId: z.string().min(1), visibility: z.enum(VISIBILITY) })
    .parse(raw);
  return ctx.db.run(async (tx) => {
    const r = await ensureReport(tx, ctx);
    const doc = await tx.document.findFirst({
      where: { id: documentId, deletedAt: null, approvedAt: { not: null } },
    });
    if (!doc) throw new DomainError('validation', 'document_not_approved');
    if (visibility === 'private') {
      await tx.trustReportDocument.deleteMany({ where: { trustReportId: r.id, documentId } });
    } else {
      await tx.trustReportDocument.upsert({
        where: { trustReportId_documentId: { trustReportId: r.id, documentId } },
        update: { visibility },
        create: {
          organizationId: ctx.organization.id,
          trustReportId: r.id,
          documentId,
          visibility,
        },
      });
    }
    await tx.document.update({ where: { id: documentId }, data: { publicVisibility: visibility } });
    await audit(tx, ctx, {
      action: 'trust.document_set',
      entityType: 'Document',
      entityId: documentId,
      after: { visibility },
    });
  });
}

export const trustItemSchema = z.object({
  category: z.string().trim().min(2).max(80),
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().max(1000).optional().nullable(),
});

/** Medida de seguridad publicada (agrupada por categoría, que se crea si no existe). */
export async function addTrustItem(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'trustReport:edit');
  const input = trustItemSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const r = await ensureReport(tx, ctx);
    let cat = await tx.trustCategory.findFirst({ where: { name: input.category } });
    cat ??= await tx.trustCategory.create({
      data: {
        organizationId: ctx.organization.id,
        trustReportId: r.id,
        name: input.category,
        sortOrder: await tx.trustCategory.count(),
      },
    });
    const item = await tx.trustItem.create({
      data: {
        organizationId: ctx.organization.id,
        categoryId: cat.id,
        title: input.title,
        body: input.body ?? null,
        sortOrder: await tx.trustItem.count({ where: { categoryId: cat.id } }),
      },
    });
    await audit(tx, ctx, {
      action: 'trust.item_added',
      entityType: 'TrustItem',
      entityId: item.id,
      after: input,
    });
    return item;
  });
}

export async function removeTrustItem(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'trustReport:edit');
  return ctx.db.run(async (tx) => {
    const item = await tx.trustItem.findUnique({ where: { id } });
    if (!item) throw new DomainError('not_found');
    await tx.trustItem.delete({ where: { id } });
    if ((await tx.trustItem.count({ where: { categoryId: item.categoryId } })) === 0) {
      await tx.trustCategory.delete({ where: { id: item.categoryId } });
    }
    await audit(tx, ctx, {
      action: 'trust.item_removed',
      entityType: 'TrustItem',
      entityId: id,
      before: item,
    });
  });
}

export const trustFaqSchema = z.object({
  question: z.string().trim().min(5).max(300),
  answer: z.string().trim().min(2).max(2000),
});

export async function addTrustFaq(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'trustReport:edit');
  const input = trustFaqSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const r = await ensureReport(tx, ctx);
    const faq = await tx.trustFaq.create({
      data: {
        organizationId: ctx.organization.id,
        trustReportId: r.id,
        ...input,
        sortOrder: await tx.trustFaq.count(),
      },
    });
    await audit(tx, ctx, {
      action: 'trust.faq_added',
      entityType: 'TrustFaq',
      entityId: faq.id,
      after: input,
    });
    return faq;
  });
}

export async function removeTrustFaq(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'trustReport:edit');
  return ctx.db.run(async (tx) => {
    const faq = await tx.trustFaq.findUnique({ where: { id } });
    if (!faq) throw new DomainError('not_found');
    await tx.trustFaq.delete({ where: { id } });
    await audit(tx, ctx, {
      action: 'trust.faq_removed',
      entityType: 'TrustFaq',
      entityId: id,
      before: faq,
    });
  });
}

export async function setTrustPublished(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'trustReport:edit');
  const { published } = z.object({ published: z.boolean() }).parse(raw);
  return ctx.db.run(async (tx) => {
    const r = await ensureReport(tx, ctx);
    const updated = await tx.trustReport.update({
      where: { id: r.id },
      data: {
        status: published ? 'published' : 'draft',
        publishedAt: published ? new Date() : null,
      },
    });
    await audit(tx, ctx, {
      action: published ? 'trust.published' : 'trust.unpublished',
      entityType: 'TrustReport',
      entityId: r.id,
    });
    return updated;
  });
}

export const shareLinkSchema = z.object({
  name: z.string().trim().min(2).max(120),
  expiresIn: z.enum(['24h', '7d', 'never']),
  recipients: z.array(z.email().toLowerCase()).max(20).optional(),
});

const EXPIRY_MS = { '24h': 24 * 3600_000, '7d': 7 * 86_400_000, never: null } as const;

/** Enlace con token (solo se muestra una vez): da acceso aunque el reporte no esté publicado y a documentos NDA. */
export async function createShareLink(ctx: RequestContext, raw: unknown, now = new Date()) {
  requirePermission(ctx, 'trustReport:share');
  const input = shareLinkSchema.parse(raw);
  const token = randomBytes(24).toString('base64url');
  return ctx.db.run(async (tx) => {
    const r = await ensureReport(tx, ctx);
    const ms = EXPIRY_MS[input.expiresIn];
    const link = await tx.shareLink.create({
      data: {
        organizationId: ctx.organization.id,
        trustReportId: r.id,
        name: input.name,
        tokenHash: hashShareToken(token),
        recipients: input.recipients ?? [],
        expiresAt: ms ? new Date(now.getTime() + ms) : null,
        createdById: ctx.user.id,
      },
    });
    await audit(tx, ctx, {
      action: 'trust.link_created',
      entityType: 'ShareLink',
      entityId: link.id,
      after: { name: input.name, expiresAt: link.expiresAt },
    });
    return { id: link.id, slug: r.slug, token, expiresAt: link.expiresAt };
  });
}

export const TRUST_ACCESS_APPROVED_EVENT = 'trust.access_approved';

export async function listTrustAccessRequests(ctx: RequestContext) {
  requirePermission(ctx, 'trustReport:share');
  return ctx.db.run((tx) =>
    tx.trustAccessRequest.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }),
  );
}

export const trustAccessDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  expiresIn: z.enum(['24h', '7d', 'never']).default('7d'),
});

/**
 * Aprueba (crea un enlace personal y se lo envía por correo al solicitante) o
 * rechaza una solicitud pendiente.
 */
export async function decideTrustAccess(
  ctx: RequestContext,
  id: string,
  raw: unknown,
  now = new Date(),
) {
  requirePermission(ctx, 'trustReport:share');
  const input = trustAccessDecisionSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const req = await tx.trustAccessRequest.findUnique({ where: { id } });
    if (!req) throw new DomainError('not_found');
    if (req.status !== 'pending') throw new DomainError('conflict', 'already_decided');
    let shareLinkId: string | null = null;
    if (input.decision === 'approve') {
      const report = await tx.trustReport.findUniqueOrThrow({ where: { id: req.trustReportId } });
      const token = randomBytes(24).toString('base64url');
      const ms = EXPIRY_MS[input.expiresIn];
      const link = await tx.shareLink.create({
        data: {
          organizationId: ctx.organization.id,
          trustReportId: report.id,
          name: `Solicitud: ${req.company} (${req.email})`.slice(0, 120),
          tokenHash: hashShareToken(token),
          recipients: [req.email],
          expiresAt: ms ? new Date(now.getTime() + ms) : null,
          createdById: ctx.user.id,
        },
      });
      shareLinkId = link.id;
      // El token en claro viaja solo en el outbox; el worker lo borra tras enviar (D-13).
      await emitEvent(tx, ctx, TRUST_ACCESS_APPROVED_EVENT, {
        requestId: req.id,
        email: req.email,
        name: req.name,
        organizationName: ctx.organization.name,
        slug: report.slug,
        expiresAt: link.expiresAt?.toISOString() ?? null,
        token,
      });
    }
    const updated = await tx.trustAccessRequest.update({
      where: { id },
      data: {
        status: input.decision === 'approve' ? 'approved' : 'rejected',
        decidedById: ctx.user.id,
        decidedAt: now,
        shareLinkId,
      },
    });
    await audit(tx, ctx, {
      action: `trust.access_${input.decision === 'approve' ? 'approved' : 'rejected'}`,
      entityType: 'TrustAccessRequest',
      entityId: id,
      after: { email: req.email, company: req.company, shareLinkId },
    });
    return updated;
  });
}

export async function revokeShareLink(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'trustReport:share');
  return ctx.db.run(async (tx) => {
    const link = await tx.shareLink.findUnique({ where: { id } });
    if (!link) throw new DomainError('not_found');
    if (link.revokedAt) return link;
    const updated = await tx.shareLink.update({ where: { id }, data: { revokedAt: new Date() } });
    await audit(tx, ctx, { action: 'trust.link_revoked', entityType: 'ShareLink', entityId: id });
    return updated;
  });
}
