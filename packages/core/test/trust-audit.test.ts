import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { forTenant } from '@atalaya/db';
import { createOrgWithOwner, createTestPrisma, resetDatabase } from '@atalaya/db/testing';
import { seedNmxCatalog, seedPlatform } from '@atalaya/db/seed';
import {
  addTrustFaq,
  addTrustItem,
  buildAuditPackage,
  crc32,
  createDocument,
  createShareLink,
  createZip,
  getAuditView,
  getPublicTrustFile,
  getPublicTrustReport,
  getTrustEditor,
  recomputeCompliance,
  revokeShareLink,
  safeZipPath,
  setTrustDocument,
  setTrustFramework,
  setTrustPublished,
  requestTrustAccess,
  decideTrustAccess,
  listTrustAccessRequests,
  ndaFor,
  updateTrustProfile,
  uploadDocumentVersion,
  approveDocument,
  type RequestContext,
} from '../src';

describe('ZIP', () => {
  it('CRC32 conocido y rutas seguras', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(safeZipPath('../../etc/passwd')).toBe('etc/passwd');
    expect(safeZipPath('C:\\a\\b.txt')).toBe('C_/a/b.txt');
    expect(safeZipPath('docs/A.5.1/Política: v1?.pdf')).toBe('docs/A.5.1/Política_ v1_.pdf');
  });

  it('genera un ZIP válido (verificado con unzip si está disponible)', () => {
    const zip = createZip([
      { path: 'indice.csv', data: new TextEncoder().encode('a,b\n1,2\n') },
      { path: 'documentos/5.1/política.pdf', data: new Uint8Array([37, 80, 68, 70]) },
      { path: 'documentos/5.1/política.pdf', data: new Uint8Array([1]) },
    ]);
    expect(new DataView(zip.buffer).getUint32(0, true)).toBe(0x04034b50);
    const dir = mkdtempSync(join(tmpdir(), 'zip-'));
    const file = join(dir, 'p.zip');
    writeFileSync(file, zip);
    let out: string;
    try {
      out = execFileSync('unzip', ['-t', file], { encoding: 'utf8' });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return; // sin unzip en el sistema
      throw e;
    }
    expect(out).toMatch(/No errors detected/);
    expect(out).toMatch(/tica-2\.pdf/); // el nombre UTF-8 se imprime distinto según la terminal
  });
});

const prisma = createTestPrisma();
afterAll(() => prisma.$disconnect());
let owner: RequestContext;
let auditor: RequestContext;
let sales: RequestContext;

const file = (name: string) => ({
  storageKey: `org/x/${name}-${Math.random()}`,
  fileName: name,
  mimeType: 'application/pdf',
  sizeBytes: 4,
  sha256: 'b'.repeat(64),
});

beforeAll(async () => {
  await resetDatabase(prisma);
  await seedPlatform(prisma);
  await seedNmxCatalog(prisma, () => {});
  const { user, org, membership } = await createOrgWithOwner(prisma, 'Trust');
  for (const v of await prisma.frameworkVersion.findMany({ include: { framework: true } })) {
    await prisma.orgFramework.create({
      data: {
        organizationId: org.id,
        frameworkVersionId: v.id,
        status: v.framework.key === 'nmx-27001' ? 'active' : 'locked',
      },
    });
  }
  const orgInfo = { id: org.id, name: org.name, slug: org.slug, timezone: 'UTC' };
  owner = {
    user: { ...user, isPlatformAdmin: false },
    organization: orgInfo,
    membership: { id: membership.id, role: 'owner' },
    db: forTenant({ organizationId: org.id, userId: user.id }, prisma),
  };
  const mk = async (email: string, role: RequestContext['membership']['role']) => {
    const u = await prisma.user.create({ data: { email, name: email } });
    const m = await prisma.membership.create({
      data: {
        organizationId: org.id,
        userId: u.id,
        role,
        expiresAt: role === 'auditor' ? new Date(Date.now() + 86_400_000) : null,
      },
    });
    return {
      ...owner,
      user: { ...u, isPlatformAdmin: false },
      membership: { id: m.id, role },
    } as RequestContext;
  };
  auditor = await mk('auditor@trust.test', 'auditor');
  sales = await mk('ventas@trust.test', 'sales');
}, 120_000);

describe('Reporte de cumplimiento', () => {
  let slug: string;
  let publicDoc: string;
  let ndaDoc: string;

  it('editor: perfil, norma, documentos, medidas y FAQ; ventas no edita', async () => {
    const ed = await getTrustEditor(owner);
    slug = ed.report.slug;
    expect(ed.report.status).toBe('draft');
    await updateTrustProfile(owner, {
      name: 'Trust SpA',
      description: 'Software contable',
      website: 'https://trust.example.com',
      contactEmail: '',
    });
    await expect(updateTrustProfile(sales, { name: 'X' })).rejects.toMatchObject({
      code: 'forbidden',
    });
    const nmx = ed.frameworks.find((f) => f.name.startsWith('ISO/IEC 27001'))!;
    await setTrustFramework(owner, { orgFrameworkId: nmx.orgFrameworkId, included: true });

    for (const [name, vis] of [
      ['Política de seguridad', 'public'],
      ['Informe de pentest', 'nda'],
    ] as const) {
      const d = await createDocument(owner, { name });
      await uploadDocumentVersion(owner, d.id, file(`${name}.pdf`));
      await expect(
        setTrustDocument(owner, { documentId: d.id, visibility: vis }),
      ).rejects.toMatchObject({
        message: 'document_not_approved',
      });
      await approveDocument(owner, d.id);
      await setTrustDocument(owner, { documentId: d.id, visibility: vis });
      if (vis === 'public') publicDoc = d.id;
      else ndaDoc = d.id;
    }
    await addTrustItem(owner, { category: 'Cifrado', title: 'TLS 1.2+ en todos los servicios' });
    await addTrustFaq(owner, {
      question: '¿Dónde se alojan los datos?',
      answer: 'En AWS, región sa-east-1.',
    });
  });

  it('en borrador no es público; un enlace sí da acceso y cuenta visitas', async () => {
    expect(await getPublicTrustReport(prisma, slug)).toBeNull();
    await expect(createShareLink(auditor, { name: 'X', expiresIn: '24h' })).rejects.toMatchObject({
      code: 'forbidden',
    });
    const link = await createShareLink(sales, {
      name: 'Cliente Acme',
      expiresIn: '7d',
      recipients: ['compras@acme.cl'],
    });
    const viaLink = await getPublicTrustReport(prisma, slug, link.token, {
      ip: '203.0.113.9',
      userAgent: 'test',
    });
    expect(viaLink?.access).toBe('link');
    expect(viaLink?.documents.map((d) => [d.name, d.downloadable])).toEqual([
      ['Política de seguridad', true],
      ['Informe de pentest', true],
    ]);
    const visit = await prisma.shareLinkVisit.findFirstOrThrow({ where: { shareLinkId: link.id } });
    expect(visit.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(visit.ipHash).not.toContain('203.0.113.9');
    expect((await prisma.shareLink.findUniqueOrThrow({ where: { id: link.id } })).viewCount).toBe(
      1,
    );

    // Vencido o revocado: sin acceso.
    const later = new Date(Date.now() + 8 * 86_400_000);
    expect(await getPublicTrustReport(prisma, slug, link.token, undefined, later)).toBeNull();
    await revokeShareLink(sales, link.id);
    expect(await getPublicTrustReport(prisma, slug, link.token)).toBeNull();
  });

  it('publicado: NDA no descargable sin enlace; solo códigos y títulos, nunca el texto de la norma', async () => {
    await setTrustPublished(owner, { published: true });
    await recomputeCompliance(owner.db, owner.organization.id);
    const pub = await getPublicTrustReport(prisma, slug);
    expect(pub?.access).toBe('public');
    expect(pub?.documents.find((d) => d.name === 'Informe de pentest')?.downloadable).toBe(false);
    expect(await getPublicTrustFile(prisma, slug, ndaDoc)).toBeNull();
    expect(await getPublicTrustFile(prisma, slug, publicDoc)).toEqual(
      expect.objectContaining({ mimeType: 'application/pdf' }),
    );
    const nmx = pub!.frameworks[0]!;
    expect(nmx.themes.map((t) => t.code)).toEqual(['A.5', 'A.6', 'A.7', 'A.8']);
    expect(nmx.score?.applicable).toBe(93);
    const json = JSON.stringify(pub);
    expect(json).not.toMatch(/"(text|purpose|guidance|otherInfo)"/);
    const withText = await prisma.requirement.findFirst({
      where: { kind: 'control', text: { not: null } },
    });
    if (withText?.text) expect(json).not.toContain(withText.text.slice(0, 60));
    expect(json).not.toContain('compras@acme.cl');
    // Otro slug / slug inválido.
    expect(await getPublicTrustReport(prisma, '../admin')).toBeNull();
  });
});

describe('Auditoría', () => {
  it('el auditor ve cada control con sus evidencias y exporta el ZIP; no edita', async () => {
    const view = await getAuditView(auditor);
    expect(view.filter((r) => r.kind === 'control')).toHaveLength(93);
    const a51 = view.find((r) => r.code === 'A.5.1')!;
    expect(a51.evidences.length).toBeGreaterThan(0);
    await expect(updateTrustProfile(auditor, { name: 'X' })).rejects.toMatchObject({
      code: 'forbidden',
    });

    const zip = await buildAuditPackage(auditor, async () => new Uint8Array([37, 80, 68, 70]));
    expect(new DataView(zip.buffer).getUint32(0, true)).toBe(0x04034b50);
    const text = new TextDecoder().decode(zip);
    expect(text).toContain('indice.csv');
    expect(text).toContain('requisito,tipo,titulo,estado,evidencia');
    expect(
      await prisma.auditExport.count({
        where: { organizationId: owner.organization.id, status: 'done' },
      }),
    ).toBe(1);
    await expect(buildAuditPackage(sales, async () => new Uint8Array())).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('solicitudes de acceso con NDA', () => {
  it('pide acceso, notifica, aprueba con enlace personal y no repite', async () => {
    await setTrustPublished(owner, { published: true });
    const report = await prisma.trustReport.findFirstOrThrow({
      where: { organizationId: owner.organization.id },
    });
    const nda = ndaFor((report.companyProfile as { ndaText?: string }).ndaText);
    const base = {
      name: 'Carla Compras',
      email: 'Carla@Cliente.cl',
      company: 'Cliente SpA',
      acceptNda: true,
      ndaVersion: nda.version,
    };
    // Sin aceptar el NDA, con versión vieja o con el campo trampa lleno: rechazado.
    await expect(
      requestTrustAccess(prisma, report.slug, { ...base, acceptNda: false }),
    ).rejects.toThrow();
    await expect(
      requestTrustAccess(prisma, report.slug, { ...base, ndaVersion: '000000000000' }),
    ).rejects.toMatchObject({ message: 'nda_changed' });
    await expect(
      requestTrustAccess(prisma, report.slug, { ...base, website: 'http://spam' }),
    ).rejects.toThrow();
    await expect(requestTrustAccess(prisma, 'no-existe', base)).rejects.toMatchObject({
      code: 'not_found',
    });

    expect(await requestTrustAccess(prisma, report.slug, base, { ip: '1.2.3.4' })).toEqual({
      ok: true,
    });
    // Repetida: misma respuesta, sin duplicar.
    expect(await requestTrustAccess(prisma, report.slug, base)).toEqual({ ok: true });
    const list = await listTrustAccessRequests(owner);
    expect(list).toHaveLength(1);
    expect(list[0]!.email).toBe('carla@cliente.cl');
    expect(list[0]!.ipHash).not.toContain('1.2.3.4');
    expect(await prisma.domainEvent.count({ where: { type: 'trust.access_requested' } })).toBe(1);

    await expect(listTrustAccessRequests(auditor)).rejects.toThrow();
    await decideTrustAccess(owner, list[0]!.id, { decision: 'approve' });
    await expect(
      decideTrustAccess(owner, list[0]!.id, { decision: 'reject' }),
    ).rejects.toMatchObject({ message: 'already_decided' });
    const ev = await prisma.domainEvent.findFirstOrThrow({
      where: { type: 'trust.access_approved' },
    });
    const token = (ev.payload as { token: string }).token;
    const view = await getPublicTrustReport(prisma, report.slug, token);
    expect(view?.access).toBe('link');
    const link = await prisma.shareLink.findFirstOrThrow({
      where: { id: (await listTrustAccessRequests(owner))[0]!.shareLinkId! },
    });
    expect(link.recipients).toEqual(['carla@cliente.cl']);
    expect(link.expiresAt).not.toBeNull();
  });
});
