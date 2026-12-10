import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { forTenant } from '@atalaya/db';
import { createTestPrisma, resetDatabase, createOrgWithOwner } from '@atalaya/db/testing';
import { seedNmxCatalog, seedPlatform } from '@atalaya/db/seed';
import {
  addActivityLink,
  approveDocument,
  DomainError,
  getActivity,
  getComplianceOverview,
  getImplementationOverview,
  maintainDocument,
  setDocumentReviewPeriod,
  recomputeCompliance,
  refreshDocumentStatuses,
  setControlApplicability,
  transitionActivity,
  uploadFinalDocument,
  createDocument,
  uploadDocumentVersion,
  type RequestContext,
} from '../src';

const prisma = createTestPrisma();
afterAll(() => prisma.$disconnect());

const file = (name = 'politica.pdf') => ({
  storageKey: `org/${name}-${Math.random()}`,
  fileName: name,
  mimeType: 'application/pdf',
  sizeBytes: 1234,
  sha256: 'a'.repeat(64),
});

let owner: RequestContext;
let consultant: RequestContext;
let viewer: RequestContext;

beforeAll(async () => {
  await resetDatabase(prisma);
  await seedPlatform(prisma);
  await seedNmxCatalog(prisma, () => {});
  const { user, org, membership } = await createOrgWithOwner(prisma, 'Fase2');
  const orgInfo = { id: org.id, name: org.name, slug: org.slug, timezone: 'UTC' };
  const mk = async (email: string, role: RequestContext['membership']['role']) => {
    const u = await prisma.user.create({ data: { email, name: email } });
    const m = await prisma.membership.create({
      data: { organizationId: org.id, userId: u.id, role },
    });
    return { u, m };
  };
  const c = await mk('consultor@f2.test', 'consultant');
  const v = await mk('viewer@f2.test', 'viewer');
  const ctx = (
    u: { id: string; email: string; name: string | null },
    m: { id: string; role: string },
  ) => ({
    user: { ...u, isPlatformAdmin: false },
    organization: orgInfo,
    membership: { id: m.id, role: m.role as RequestContext['membership']['role'] },
    db: forTenant({ organizationId: org.id, userId: u.id }, prisma),
  });
  owner = ctx(user, membership);
  consultant = ctx(c.u, c.m);
  viewer = ctx(v.u, v.m);
}, 120_000);

async function activityByKey(key: string) {
  const o = await getImplementationOverview(owner);
  const a = o.phases.flatMap((p) => p.activities).find((x) => x.key === key);
  if (!a) throw new Error(key);
  return a;
}

describe('Implementación: flujo de 7 pasos', () => {
  it('crea las 30 actividades con 0 % de avance', async () => {
    const o = await getImplementationOverview(owner);
    expect(o.phases).toHaveLength(7);
    expect(o.progress).toEqual(expect.objectContaining({ total: 30, done: 0, percent: 0 }));
  });

  it('recorre los 7 pasos con los roles correctos y alimenta Documentos y Cumplimiento', async () => {
    const a = await activityByKey('inteligencia-amenazas');
    await transitionActivity(owner, a.id, { action: 'start' });
    await addActivityLink(owner, a.id, { title: 'Borrador', url: 'https://docs.example.com/x' });
    await expect(
      addActivityLink(owner, a.id, { title: 'x', url: 'javascript:alert(1)' }),
    ).rejects.toThrow();
    await transitionActivity(owner, a.id, { action: 'submit_for_review' });

    // El viewer no puede revisar; el consultor pide cambios con nota.
    await expect(
      transitionActivity(viewer, a.id, { action: 'approve_review' }),
    ).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      transitionActivity(consultant, a.id, { action: 'request_changes' }),
    ).rejects.toMatchObject({
      code: 'conflict',
    });
    await transitionActivity(consultant, a.id, {
      action: 'request_changes',
      note: 'Falta gestión de claves',
    });
    await transitionActivity(owner, a.id, { action: 'resubmit' });
    await transitionActivity(consultant, a.id, { action: 'approve_review' });

    // El consultor no aprueba (paso 5 es de la dirección).
    await expect(
      transitionActivity(consultant, a.id, { action: 'approve' }),
    ).rejects.toBeInstanceOf(DomainError);
    await transitionActivity(owner, a.id, { action: 'approve' });
    await expect(transitionActivity(owner, a.id, { action: 'upload_final' })).rejects.toThrow();
    const { documentId } = await uploadFinalDocument(owner, a.id, file());
    await transitionActivity(owner, a.id, { action: 'mark_communicated' });

    const detail = await getActivity(owner, a.id);
    expect(detail.state).toBe('done');
    expect(detail.transitions.map((t) => t.toState)).toHaveLength(8);
    expect(detail.links).toHaveLength(1);

    const doc = await prisma.document.findUniqueOrThrow({ where: { id: documentId } });
    expect(doc.status).toBe('approved');
    expect(doc.expiresAt).not.toBeNull();

    await recomputeCompliance(owner.db, owner.organization.id);
    const overview = await getComplianceOverview(owner);
    // A.5.7 solo exige el documento de la actividad (A.8.24 además exige monitoreo de dominios).
    const org = overview.themes.find((t) => t.code === 'A.5')!;
    expect(org.items.find((c) => c.code === 'A.5.7')?.status).toBe('compliant');
    expect(overview.controlsScore).toEqual(
      expect.objectContaining({ applicable: 93, compliant: 1, percent: 1 }),
    );

    const progress = (await getImplementationOverview(owner)).progress;
    expect(progress.done).toBe(1);

    const events = await prisma.domainEvent.findMany({
      where: { organizationId: owner.organization.id },
    });
    expect(events.map((e) => e.type)).toEqual(
      expect.arrayContaining(['activity.transitioned', 'document.approved']),
    );
  });

  it('las actividades deshabilitadas no avanzan', async () => {
    const a = await activityByKey('desarrollo-seguro');
    await prisma.orgActivity.update({ where: { id: a.id }, data: { disabled: true } });
    await expect(transitionActivity(owner, a.id, { action: 'start' })).rejects.toMatchObject({
      details: { reason: 'activity_disabled' },
    });
  });
});

describe('Documentos y vigencia', () => {
  it('mantener renueva el vencimiento y vencido deja de cumplir', async () => {
    const doc = await prisma.document.findFirstOrThrow({
      where: { organizationId: owner.organization.id },
    });
    const past = new Date('2020-01-01T00:00:00Z');
    await prisma.document.update({ where: { id: doc.id }, data: { expiresAt: past } });
    const res = await refreshDocumentStatuses(prisma);
    expect(res.changed).toBeGreaterThanOrEqual(1);
    expect((await prisma.document.findUniqueOrThrow({ where: { id: doc.id } })).status).toBe(
      'expired',
    );

    await recomputeCompliance(owner.db, owner.organization.id);
    let ov = await getComplianceOverview(owner);
    expect(ov.controlsScore.compliant).toBe(0);

    await expect(maintainDocument(viewer, doc.id, {})).rejects.toMatchObject({ code: 'forbidden' });
    const m = await maintainDocument(owner, doc.id, { note: 'Sin cambios' });
    expect(m.status).toBe('approved');
    await recomputeCompliance(owner.db, owner.organization.id);
    ov = await getComplianceOverview(owner);
    expect(ov.controlsScore.compliant).toBe(1);
  });

  it('nueva versión queda en borrador hasta aprobarla', async () => {
    const d = await createDocument(owner, { name: 'Procedimiento de respaldos', kind: 'custom' });
    const { document, version } = await uploadDocumentVersion(owner, d.id, file('resp.pdf'));
    expect(version.versionLabel).toBe('1.0');
    expect(document.status).toBe('draft');
    await expect(approveDocument(consultant, d.id)).rejects.toMatchObject({ code: 'forbidden' });
    const ok = await approveDocument(owner, d.id);
    expect(ok.status).toBe('approved');
  });

  it('período de revisión: recalcula el vencimiento desde la última aprobación', async () => {
    const d = await createDocument(owner, { name: 'Política de claves', kind: 'custom' });
    await uploadDocumentVersion(owner, d.id, file('claves.pdf'));
    const approvedAt = new Date('2026-01-15T00:00:00Z');
    await approveDocument(owner, d.id, approvedAt);
    let doc = await prisma.document.findUniqueOrThrow({ where: { id: d.id } });
    expect(doc.reviewPeriodMonths).toBe(12);
    expect(doc.expiresAt?.toISOString().slice(0, 10)).toBe('2027-01-15');

    await expect(
      setDocumentReviewPeriod(viewer, d.id, { reviewPeriodMonths: 6 }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(setDocumentReviewPeriod(owner, d.id, { reviewPeriodMonths: 0 })).rejects.toThrow();

    // Mismo punto de partida (aprobación), nuevo plazo: 6 meses.
    const now = new Date('2026-03-01T00:00:00Z');
    doc = await setDocumentReviewPeriod(owner, d.id, { reviewPeriodMonths: '6' }, now);
    expect(doc.reviewPeriodMonths).toBe(6);
    expect(doc.expiresAt?.toISOString().slice(0, 10)).toBe('2026-07-15');
    expect(doc.status).toBe('approved');

    // Acortar a 1 mes lo deja vencido respecto de hoy.
    doc = await setDocumentReviewPeriod(owner, d.id, { reviewPeriodMonths: 1 }, now);
    expect(doc.expiresAt?.toISOString().slice(0, 10)).toBe('2026-02-15');
    expect(doc.status).toBe('expired');
  });

  it('borrador: el período se guarda y vence recién al aprobar', async () => {
    const d = await createDocument(owner, { name: 'Plan de continuidad', kind: 'custom' });
    const doc = await setDocumentReviewPeriod(owner, d.id, { reviewPeriodMonths: 24 });
    expect(doc.reviewPeriodMonths).toBe(24);
    expect(doc.expiresAt).toBeNull();
  });
});

describe('Declaración de Aplicabilidad', () => {
  it('excluir un control exige justificación y lo saca del denominador', async () => {
    const req = await prisma.requirement.findFirstOrThrow({ where: { code: 'A.7.1' } });
    await expect(setControlApplicability(owner, req.id, { applicable: false })).rejects.toThrow();
    await setControlApplicability(owner, req.id, {
      applicable: false,
      justification: 'Sin oficinas físicas: 100 % remoto',
    });
    await recomputeCompliance(owner.db, owner.organization.id);
    const ov = await getComplianceOverview(owner);
    expect(ov.controlsScore.applicable).toBe(92);
    expect(ov.controlsScore.notApplicable).toBe(1);
  });

  it('aislamiento: otra organización no ve los estados', async () => {
    const other = await createOrgWithOwner(prisma, 'Otra');
    const db = forTenant({ organizationId: other.org.id, userId: other.user.id }, prisma);
    const rows = await db.run((tx) => tx.controlStatus.findMany());
    expect(rows).toHaveLength(0);
  });
});
