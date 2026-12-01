/**
 * Vista pública del Reporte de cumplimiento (`/trust/:slug`), sin sesión.
 *
 * Usa el cliente sin alcance (no hay organización en contexto), así que TODA
 * consulta filtra por `organizationId` del reporte encontrado. El DTO devuelto se
 * arma campo por campo: solo códigos y títulos de controles, nunca el texto de la
 * norma (D-04), y solo documentos con la visibilidad que corresponda al acceso.
 */
import { createHash } from 'node:crypto';
import type { SystemPrisma } from '@atalaya/db/unsafe';
import { complianceScore, type ControlStatusValue } from '../compliance/engine';
import { hashShareToken } from './trust';

export type TrustAccess = 'public' | 'link';

async function resolveAccess(
  prisma: SystemPrisma,
  slug: string,
  token: string | null | undefined,
  now: Date,
) {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const report = await prisma.trustReport.findUnique({ where: { slug } });
  if (!report) return null;
  if (token && /^[A-Za-z0-9_-]{20,64}$/.test(token)) {
    const link = await prisma.shareLink.findUnique({ where: { tokenHash: hashShareToken(token) } });
    if (
      link &&
      link.trustReportId === report.id &&
      !link.revokedAt &&
      (!link.expiresAt || link.expiresAt.getTime() > now.getTime())
    ) {
      return { report, access: 'link' as TrustAccess, link };
    }
  }
  if (report.status === 'published') return { report, access: 'public' as TrustAccess, link: null };
  return null;
}

/** Visibilidades que puede descargar cada tipo de acceso. */
export function downloadable(access: TrustAccess, visibility: string): boolean {
  if (visibility === 'public') return true;
  return access === 'link' && (visibility === 'nda' || visibility === 'on_request');
}

export async function getPublicTrustReport(
  prisma: SystemPrisma,
  slug: string,
  token?: string | null,
  visitor?: { ip?: string | null; userAgent?: string | null },
  now = new Date(),
) {
  const found = await resolveAccess(prisma, slug, token, now);
  if (!found) return null;
  const { report, access, link } = found;
  const organizationId = report.organizationId;

  if (link) {
    const salt = process.env.AUTH_SECRET ?? '';
    await prisma.$transaction([
      prisma.shareLink.update({ where: { id: link.id }, data: { viewCount: { increment: 1 } } }),
      prisma.shareLinkVisit.create({
        data: {
          organizationId,
          shareLinkId: link.id,
          ipHash: visitor?.ip
            ? createHash('sha256').update(`${salt}:${visitor.ip}`).digest('hex')
            : null,
          userAgent: visitor?.userAgent?.slice(0, 300) ?? null,
        },
      }),
    ]);
  }

  const [org, frameworks, docs, categories, faqs] = await Promise.all([
    prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { name: true, logoFileId: true },
    }),
    prisma.trustReportFramework.findMany({
      where: { organizationId, trustReportId: report.id },
      include: {
        orgFramework: { include: { frameworkVersion: { include: { framework: true } } } },
      },
    }),
    prisma.trustReportDocument.findMany({
      where: {
        organizationId,
        trustReportId: report.id,
        document: { deletedAt: null, approvedAt: { not: null } },
      },
      include: {
        document: { select: { id: true, name: true, approvedAt: true, expiresAt: true } },
      },
    }),
    prisma.trustCategory.findMany({
      where: { organizationId, trustReportId: report.id },
      orderBy: { sortOrder: 'asc' },
      include: { items: { orderBy: { sortOrder: 'asc' }, select: { title: true, body: true } } },
    }),
    prisma.trustFaq.findMany({
      where: { organizationId, trustReportId: report.id },
      orderBy: { sortOrder: 'asc' },
      select: { question: true, answer: true },
    }),
  ]);

  const frameworkCards = [];
  for (const f of frameworks) {
    const v = f.orgFramework.frameworkVersion;
    const themes = await prisma.requirement.findMany({
      where: { frameworkVersionId: v.id, kind: 'theme' },
      orderBy: { sortOrder: 'asc' },
      select: { id: true, code: true, title: true },
    });
    const controls = await prisma.requirement.findMany({
      where: { frameworkVersionId: v.id, kind: 'control' },
      orderBy: { sortOrder: 'asc' },
      select: { id: true, code: true, title: true, parentId: true },
    });
    const statuses = await prisma.controlStatus.findMany({
      where: { organizationId, requirementId: { in: controls.map((c) => c.id) } },
      select: { requirementId: true, status: true },
    });
    const st = new Map(statuses.map((s) => [s.requirementId, s.status as ControlStatusValue]));
    const statusOf = (id: string): ControlStatusValue => st.get(id) ?? 'non_compliant';
    frameworkCards.push({
      name: v.framework.displayName,
      variant: v.variant,
      status: f.orgFramework.status,
      certifiedAt: f.orgFramework.certifiedAt,
      score: controls.length > 0 ? complianceScore(controls.map((c) => statusOf(c.id))) : null,
      themes: themes.map((t) => {
        const items = controls.filter((c) => c.parentId === t.id);
        return {
          code: t.code,
          title: t.title,
          score: complianceScore(items.map((c) => statusOf(c.id))),
          // Solo código, título y estado: el texto de la norma nunca sale (D-04).
          controls: items.map((c) => ({ code: c.code, title: c.title, status: statusOf(c.id) })),
        };
      }),
    });
  }

  const profile = report.companyProfile as {
    name?: string;
    description?: string;
    website?: string;
    contactEmail?: string;
  };
  return {
    access,
    slug: report.slug,
    company: {
      name: profile.name ?? org.name,
      description: profile.description ?? null,
      website: profile.website ?? null,
      contactEmail: profile.contactEmail ?? null,
      hasLogo: Boolean(org.logoFileId),
    },
    publishedAt: report.publishedAt,
    frameworks: frameworkCards,
    documents: docs
      .filter((d) => d.visibility !== 'private')
      .map((d) => ({
        id: d.document.id,
        name: d.document.name,
        visibility: d.visibility,
        approvedAt: d.document.approvedAt,
        expiresAt: d.document.expiresAt,
        downloadable: downloadable(access, d.visibility),
      })),
    categories: categories.map((c) => ({ name: c.name, items: c.items })),
    faqs,
  };
}

/** Archivo descargable de un documento del reporte, si el acceso lo permite. */
export async function getPublicTrustFile(
  prisma: SystemPrisma,
  slug: string,
  documentId: string,
  token?: string | null,
  now = new Date(),
) {
  const found = await resolveAccess(prisma, slug, token, now);
  if (!found) return null;
  const entry = await prisma.trustReportDocument.findFirst({
    where: {
      organizationId: found.report.organizationId,
      trustReportId: found.report.id,
      documentId,
    },
    include: { document: { include: { currentVersion: { include: { file: true } } } } },
  });
  const file = entry?.document.currentVersion?.file;
  if (!entry || !file || entry.document.deletedAt || !entry.document.approvedAt) return null;
  if (!downloadable(found.access, entry.visibility)) return null;
  return { storageKey: file.storageKey, fileName: file.fileName, mimeType: file.mimeType };
}

/** Logo de la organización del reporte (si el reporte es accesible). */
export async function getPublicTrustLogo(
  prisma: SystemPrisma,
  slug: string,
  token?: string | null,
  now = new Date(),
) {
  const found = await resolveAccess(prisma, slug, token, now);
  if (!found) return null;
  const org = await prisma.organization.findUnique({ where: { id: found.report.organizationId } });
  if (!org?.logoFileId) return null;
  return prisma.file.findFirst({ where: { id: org.logoFileId, organizationId: org.id } });
}
