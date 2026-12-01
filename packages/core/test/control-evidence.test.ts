import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { forTenant } from '@atalaya/db';
import { createOrgWithOwner, createTestPrisma, resetDatabase } from '@atalaya/db/testing';
import { seedNmxCatalog, seedPlatform } from '@atalaya/db/seed';
import {
  addControlEvidenceFile,
  buildAuditPackage,
  createControlEvidence,
  deleteControlEvidence,
  getAuditView,
  getComplianceOverview,
  getControlEvidence,
  recomputeCompliance,
  setControlEvidenceApproval,
  suggestionsFor,
  updateControlEvidence,
  type RequestContext,
} from '../src';

const prisma = createTestPrisma();
afterAll(() => prisma.$disconnect());
let owner: RequestContext;
let editor: RequestContext;

const png = (name: string) => ({
  storageKey: `org/x/${name}-${Math.random()}`,
  fileName: name,
  mimeType: 'image/png',
  sizeBytes: 10,
  sha256: 'd'.repeat(64),
});

beforeAll(async () => {
  await resetDatabase(prisma);
  await seedPlatform(prisma);
  await seedNmxCatalog(prisma, () => {});
  const { user, org, membership } = await createOrgWithOwner(prisma, 'Evid');
  owner = {
    user: { ...user, isPlatformAdmin: false },
    organization: { id: org.id, name: org.name, slug: org.slug, timezone: 'UTC' },
    membership: { id: membership.id, role: 'owner' },
    db: forTenant({ organizationId: org.id, userId: user.id }, prisma),
  };
  const eu = await prisma.user.create({ data: { email: 'ed@evid.test', name: 'Ed' } });
  const em = await prisma.membership.create({
    data: { organizationId: org.id, userId: eu.id, role: 'editor' },
  });
  editor = {
    ...owner,
    user: { ...eu, isPlatformAdmin: false },
    membership: { id: em.id, role: 'editor' },
  };
}, 120_000);

const statusOf = async (code: string) => {
  await recomputeCompliance(owner.db, owner.organization.id);
  const ov = await getComplianceOverview(owner);
  return ov.themes.flatMap((t) => t.items).find((i) => i.code === code)!;
};

describe('evidencias por control', () => {
  it('sugerencias por control', () => {
    expect(suggestionsFor('A.8.13').map((s) => s.key)).toEqual(['8.13#0', '8.13#1']);
    expect(suggestionsFor('A.8.13')[1]?.title).toMatch(/restauración/);
  });

  it('captura aprobada cumple la evidencia requerida; borrador o vencida no', async () => {
    const a57 = await prisma.requirement.findFirstOrThrow({ where: { code: 'A.5.7' } });
    const detail = await getControlEvidence(owner, a57.id);
    expect(detail.suggestions.length).toBeGreaterThanOrEqual(2);
    const doc = detail.evidences.find((e) => e.sourceType === 'document')!;
    expect((await statusOf('A.5.7')).status).toBe('non_compliant');

    // Evidencia de otro control: rechazada.
    const other = await prisma.evidenceRequirement.findFirstOrThrow({
      where: { requirement: { code: 'A.8.24' } },
    });
    await expect(
      createControlEvidence(editor, a57.id, {
        title: 'Otra cosa',
        evidenceRequirementId: other.id,
      }),
    ).rejects.toMatchObject({ message: 'evidence_not_of_control' });

    const ev = await createControlEvidence(editor, a57.id, {
      title: detail.suggestions[0]!.title,
      suggestionKey: detail.suggestions[0]!.key,
      evidenceRequirementId: doc.id,
    });
    await expect(
      setControlEvidenceApproval(owner, ev.id, { approved: true }),
    ).rejects.toMatchObject({
      message: 'evidence_empty',
    });
    await addControlEvidenceFile(editor, ev.id, png('feed-amenazas.png'));
    expect((await statusOf('A.5.7')).status).toBe('non_compliant'); // aún en borrador

    await expect(
      setControlEvidenceApproval(editor, ev.id, { approved: true }),
    ).rejects.toMatchObject({
      code: 'forbidden',
    });
    await setControlEvidenceApproval(owner, ev.id, { approved: true });
    expect((await statusOf('A.5.7')).status).toBe('compliant');
    expect((await getControlEvidence(owner, a57.id)).suggestions[0]?.used).toBe(true);

    // Editar el contenido la devuelve a borrador (hay que volver a aprobar).
    await updateControlEvidence(editor, ev.id, { description: 'Feed de CSIRT y del fabricante' });
    expect((await statusOf('A.5.7')).status).toBe('non_compliant');
    await setControlEvidenceApproval(owner, ev.id, { approved: true });

    // Vencida: deja de cumplir.
    await updateControlEvidence(owner, ev.id, { validUntil: '2020-01-01' });
    await setControlEvidenceApproval(owner, ev.id, { approved: true });
    expect((await statusOf('A.5.7')).status).toBe('non_compliant');
    await updateControlEvidence(owner, ev.id, { validUntil: '' });
    await setControlEvidenceApproval(owner, ev.id, { approved: true });
    expect((await statusOf('A.5.7')).status).toBe('compliant');
  });

  it('libre (sin sugerencia ni requisito) queda como respaldo; aparece en Auditoría y en el ZIP', async () => {
    const a813 = await prisma.requirement.findFirstOrThrow({ where: { code: 'A.8.13' } });
    const free = await createControlEvidence(editor, a813.id, {
      title: 'Prueba de restauración de marzo',
    });
    await addControlEvidenceFile(editor, free.id, png('restauracion.png'));
    await setControlEvidenceApproval(owner, free.id, { approved: true });

    const view = await getAuditView(owner);
    expect(view.find((r) => r.code === 'A.8.13')?.uploads.map((u) => u.title)).toEqual([
      'Prueba de restauración de marzo',
    ]);
    const zip = new TextDecoder().decode(
      await buildAuditPackage(owner, async () => new Uint8Array([1, 2, 3])),
    );
    expect(zip).toContain('evidencias/A.8.13/restauracion.png');
    expect(zip).toContain('evidencias/A.5.7/feed-amenazas.png');

    await deleteControlEvidence(editor, free.id);
    expect((await getAuditView(owner)).find((r) => r.code === 'A.8.13')?.uploads).toEqual([]);
  });
});
