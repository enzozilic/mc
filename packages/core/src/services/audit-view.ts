/**
 * Fase 6: Auditoría. Vista de solo lectura de cada requisito con todas sus
 * evidencias y exportación de un paquete ZIP con índice por control.
 * Accesible al rol `auditor` (con vencimiento obligatorio, D-05).
 */
import type { RequestContext } from '../context';
import { requirePermission } from '../context';
import { audit } from '../audit';
import { inSequence } from '../lib/sequence';
import { toCsv } from '../registers/rules';
import { createZip, type ZipEntry } from '../lib/zip';
import { primaryFrameworkVersionId } from './compliance';

export async function getAuditView(ctx: RequestContext) {
  requirePermission(ctx, 'audit:read');
  return ctx.db.run(async (tx) => {
    const fvId = await primaryFrameworkVersionId(tx);
    const [reqs, statuses, links, applic, docLinks, checks] = await inSequence([
      tx.requirement.findMany({
        where: { frameworkVersionId: fvId, kind: { in: ['clause', 'control'] } },
        orderBy: { sortOrder: 'asc' },
        select: {
          id: true,
          code: true,
          title: true,
          kind: true,
          evidences: {
            orderBy: { code: 'asc' },
            select: {
              id: true,
              code: true,
              title: true,
              sourceType: true,
              sourceKey: true,
              fuente: true,
              derivada: true,
            },
          },
        },
      }),
      tx.controlStatus.findMany(),
      tx.evidenceLink.findMany(),
      tx.controlApplicability.findMany(),
      tx.documentRequirement.findMany({
        where: { evidenceRequirementId: { not: null }, document: { deletedAt: null } },
        select: {
          evidenceRequirementId: true,
          document: {
            select: {
              id: true,
              name: true,
              status: true,
              approvedAt: true,
              expiresAt: true,
              currentVersion: {
                select: { versionLabel: true, file: { select: { fileName: true } } },
              },
            },
          },
        },
      }),
      tx.checkResult.findMany({
        select: { checkKey: true, targetRef: true, status: true, lastRunAt: true },
      }),
    ]);
    // Evidencias cargadas por control (D-38).
    const uploads = await tx.controlEvidence.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        requirementId: true,
        evidenceRequirementId: true,
        title: true,
        description: true,
        status: true,
        approvedAt: true,
        validUntil: true,
        files: {
          select: {
            file: { select: { id: true, fileName: true, storageKey: true, mimeType: true } },
          },
        },
      },
    });
    const st = new Map(statuses.map((s) => [s.requirementId, s]));
    const link = new Map(links.map((l) => [l.evidenceRequirementId, l]));
    const ap = new Map(applic.map((a) => [a.requirementId, a]));
    return reqs
      .filter(
        (r) =>
          r.evidences.length > 0 ||
          r.kind === 'control' ||
          uploads.some((u) => u.requirementId === r.id),
      )
      .map((r) => ({
        id: r.id,
        code: r.code,
        title: r.title,
        kind: r.kind,
        status:
          ap.get(r.id)?.applicable === false
            ? 'not_applicable'
            : (st.get(r.id)?.status ?? 'non_compliant'),
        justification:
          ap.get(r.id)?.applicable === false ? (ap.get(r.id)?.justification ?? null) : null,
        uploads: uploads.filter((u) => u.requirementId === r.id),
        evidences: r.evidences.map((e) => ({
          ...e,
          status: link.get(e.id)?.status ?? 'missing',
          validUntil: link.get(e.id)?.validUntil ?? null,
          documents: docLinks
            .filter((d) => d.evidenceRequirementId === e.id)
            .map((d) => d.document),
          checks:
            e.sourceType === 'check' && e.sourceKey
              ? checks.filter((c) => `check:${c.checkKey}` === e.sourceKey)
              : [],
        })),
      }));
  });
}

/**
 * Paquete ZIP de auditoría: `indice.csv` (una fila por evidencia), `LEEME.txt` y
 * la versión vigente de cada documento aprobado en `documentos/<código>/`.
 * `readFile` lee del almacenamiento (lo provee la capa web).
 */
export async function buildAuditPackage(
  ctx: RequestContext,
  readFile: (storageKey: string) => Promise<Uint8Array>,
  now = new Date(),
) {
  requirePermission(ctx, 'audit:export');
  const view = await getAuditView(ctx);
  const rows: unknown[][] = [
    [
      'requisito',
      'tipo',
      'titulo',
      'estado',
      'evidencia',
      'titulo_evidencia',
      'fuente_evidencia',
      'tipo_fuente',
      'derivada',
      'estado_evidencia',
      'vigente_hasta',
      'respaldo',
    ],
  ];
  const entries: ZipEntry[] = [];
  const docIds = await ctx.db.run((tx) =>
    tx.document.findMany({
      where: { deletedAt: null, approvedAt: { not: null } },
      select: {
        id: true,
        name: true,
        currentVersion: {
          select: { versionLabel: true, file: { select: { storageKey: true, fileName: true } } },
        },
      },
    }),
  );
  const docsById = new Map(docIds.map((d) => [d.id, d]));
  const included = new Set<string>();
  for (const r of view) {
    for (const e of r.evidences) {
      const support = [
        ...e.documents.map((d) => `${d.name} v${d.currentVersion?.versionLabel ?? '?'}`),
        ...e.checks.map((c) => `${c.targetRef}: ${c.status}`),
      ].join(' | ');
      rows.push([
        r.code,
        r.kind,
        r.title,
        r.status,
        e.code,
        e.title,
        e.fuente,
        e.sourceType,
        e.derivada ? 'sí' : 'no',
        e.status,
        e.validUntil,
        support,
      ]);
      for (const d of e.documents) {
        const doc = docsById.get(d.id);
        const file = doc?.currentVersion?.file;
        const key = `${r.code}:${d.id}`;
        if (!file || included.has(key)) continue;
        included.add(key);
        entries.push({
          path: `documentos/${r.code}/${file.fileName}`,
          data: await readFile(file.storageKey),
        });
      }
    }
    for (const u of r.uploads.filter((x) => x.status === 'approved')) {
      rows.push([
        r.code,
        r.kind,
        r.title,
        r.status,
        'cargada',
        u.title,
        'Evidencia cargada por la organización',
        'manual',
        'no',
        u.validUntil && u.validUntil < now ? 'invalid' : 'valid',
        u.validUntil,
        u.files.map((f) => f.file.fileName).join(' | ') || (u.description ?? ''),
      ]);
      for (const f of u.files) {
        entries.push({
          path: `evidencias/${r.code}/${f.file.fileName}`,
          data: await readFile(f.file.storageKey),
        });
      }
    }
    if (r.evidences.length === 0 && r.uploads.length === 0)
      rows.push([
        r.code,
        r.kind,
        r.title,
        r.status,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        r.justification ?? '',
      ]);
  }
  const enc = new TextEncoder();
  entries.unshift(
    { path: 'indice.csv', data: enc.encode(toCsv(rows)) },
    {
      path: 'LEEME.txt',
      data: enc.encode(
        [
          `Paquete de auditoría — ${ctx.organization.name}`,
          `Generado: ${now.toISOString()} por ${ctx.user.email}`,
          '',
          'indice.csv: una fila por evidencia de cada cláusula y control (estado, fuente y respaldo).',
          'documentos/<código>/: versión vigente de cada documento aprobado que respalda el requisito.',
          'evidencias/<código>/: capturas y archivos de las evidencias cargadas y aprobadas por control.',
          'Las evidencias "derivadas" las definió la plataforma a partir del plan de implementación; no son texto de la norma.',
        ].join('\r\n'),
      ),
    },
  );
  const zip = createZip(entries, now);
  await ctx.db.run(async (tx) => {
    const exp = await tx.auditExport.create({
      data: { organizationId: ctx.organization.id, requestedById: ctx.user.id, status: 'done' },
    });
    await audit(tx, ctx, {
      action: 'audit.exported',
      entityType: 'AuditExport',
      entityId: exp.id,
      after: { files: entries.length, bytes: zip.length },
    });
  });
  return zip;
}
