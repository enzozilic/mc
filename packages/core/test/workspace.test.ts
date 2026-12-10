import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { forTenant } from '@atalaya/db';
import { createOrgWithOwner, createTestPrisma, resetDatabase } from '@atalaya/db/testing';
import { seedNmxCatalog, seedPlatform } from '@atalaya/db/seed';
import {
  addCommitteeMember,
  createAsset,
  createPerson,
  createTask,
  deleteTask,
  desiredAutomatedTasks,
  evaluateOnboarding,
  getCommandCenter,
  getComplianceOverview,
  getImplementationOverview,
  getOnboarding,
  getPlanOverview,
  grantAccess,
  isOverdue,
  listTasks,
  planTaskSync,
  requestFramework,
  setTaskStatus,
  storedSourceType,
  completeOnboardingStep,
  syncAutomatedTasks,
  terminatePerson,
  updateAsset,
  updateCompany,
  updateTask,
  upsertAssignmentRule,
  type OnboardingFacts,
  type RequestContext,
} from '../src';

const NOW = new Date('2026-06-15T12:00:00Z');

describe('tareas automáticas (puras)', () => {
  const empty = { documents: [], assets: [], risks: [], accessGrants: [], accessReviews: [] };

  it('deriva tareas de cada módulo de origen', () => {
    const d = desiredAutomatedTasks(
      {
        ...empty,
        documents: [
          { id: 'd1', name: 'Política', status: 'expired', expiresAt: null },
          { id: 'd2', name: 'Alcance', status: 'approved', expiresAt: null },
        ],
        accessGrants: [
          { id: 'g1', personName: 'Ana', systemName: 'CRM', issues: ['incomplete_offboarding'] },
        ],
        accessReviews: [
          { id: 'c1', name: 'Q2', status: 'open', dueAt: new Date('2026-06-01'), pending: 3 },
        ],
      },
      NOW,
    );
    expect(d.map((t) => t.key)).toEqual([
      'document:d1:expired',
      'access_grant:g1:offboarding',
      'access_review:c1:overdue',
    ]);
    expect(d[1]!.priority).toBe('very_high');
  });

  it('plan de sincronización: crea, cierra y reabre sin duplicar', () => {
    const desired = desiredAutomatedTasks(
      { ...empty, assets: [{ id: 'a1', code: 'A1', name: 'CRM', gaps: ['owner'] }] },
      NOW,
    );
    expect(planTaskSync(desired, [])).toEqual({ create: desired, complete: [], reopen: [] });
    const stored = { id: 't1', sourceType: storedSourceType(desired[0]!), sourceId: 'a1' };
    expect(planTaskSync(desired, [{ ...stored, status: 'pending' }])).toEqual({
      create: [],
      complete: [],
      reopen: [],
    });
    expect(planTaskSync([], [{ ...stored, status: 'pending' }]).complete).toEqual(['t1']);
    expect(planTaskSync(desired, [{ ...stored, status: 'completed' }]).reopen).toEqual(['t1']);
  });

  it('vencida solo si está pendiente y la fecha ya pasó (por día)', () => {
    expect(isOverdue({ status: 'pending', dueDate: new Date('2026-06-14') }, NOW)).toBe(true);
    expect(isOverdue({ status: 'pending', dueDate: new Date('2026-06-15') }, NOW)).toBe(false);
    expect(isOverdue({ status: 'completed', dueDate: new Date('2026-01-01') }, NOW)).toBe(false);
  });
});

describe('primeros pasos (puros)', () => {
  const zero: OnboardingFacts = {
    people: 0,
    trainingCampaigns: 0,
    integrations: 0,
    domains: 0,
    devices: 0,
    startedActivities: 0,
    approvedDocuments: 0,
    assets: 0,
    risks: 0,
    accessGrants: 0,
    applicabilityDecisions: 0,
    trustReportPublished: false,
    salesMembers: 0,
    members: 1,
    committeeMembers: 0,
  };
  it('16 pasos en 5 bloques; se marcan solos y quedan guardados', () => {
    const r = evaluateOnboarding(
      { ...zero, people: 3, assets: 1 },
      new Map([['company-profile', 'manual']]),
    );
    expect(r.total).toBe(16);
    expect(r.done).toBe(3);
    expect(r.newlyAuto.sort()).toEqual(['add-staff', 'asset-inventory']);
    // Una vez guardado, no "se descompleta" aunque desaparezca el dato.
    const again = evaluateOnboarding(zero, new Map([['add-staff', 'auto']]));
    expect(again.steps.find((s) => s.key === 'add-staff')?.done).toBe(true);
    expect(again.blocksDone).toBe(0);
  });
});

const prisma = createTestPrisma();
afterAll(() => prisma.$disconnect());
let owner: RequestContext;
let viewer: RequestContext;

beforeAll(async () => {
  await resetDatabase(prisma);
  await seedPlatform(prisma);
  await seedNmxCatalog(prisma, () => {});
  const { user, org, membership } = await createOrgWithOwner(prisma, 'Workspace');
  const plan = await prisma.plan.findUniqueOrThrow({ where: { key: 'starter' } });
  await prisma.organization.update({ where: { id: org.id }, data: { planId: plan.id } });
  for (const v of await prisma.frameworkVersion.findMany({ include: { framework: true } })) {
    await prisma.orgFramework.create({
      data: {
        organizationId: org.id,
        frameworkVersionId: v.id,
        status: v.framework.key === 'nmx-27001' ? 'active' : 'locked',
      },
    });
  }
  owner = {
    user: { ...user, isPlatformAdmin: false },
    organization: { id: org.id, name: org.name, slug: org.slug, timezone: 'UTC' },
    membership: { id: membership.id, role: 'owner' },
    db: forTenant({ organizationId: org.id, userId: user.id }, prisma),
  };
  const vu = await prisma.user.create({ data: { email: 'v@ws.test', name: 'V' } });
  const vm = await prisma.membership.create({
    data: { organizationId: org.id, userId: vu.id, role: 'viewer' },
  });
  viewer = {
    ...owner,
    user: { ...vu, isPlatformAdmin: false },
    membership: { id: vm.id, role: 'viewer' },
  };
}, 120_000);

describe('Tareas', () => {
  it('manuales: regla por categoría, completar, reabrir y borrar', async () => {
    await upsertAssignmentRule(owner, {
      category: 'other',
      assigneeMembershipId: owner.membership.id,
      defaultPriority: 'high',
      defaultDueDays: 7,
    });
    const t = await createTask(owner, { title: 'Revisar contrato con proveedor' });
    expect(t).toEqual(
      expect.objectContaining({ priority: 'high', assigneeMembershipId: owner.membership.id }),
    );
    expect(t.dueDate).not.toBeNull();
    // Así envía el formulario los selects vacíos.
    const fromForm = await createTask(owner, {
      title: 'Desde formulario',
      category: null,
      priority: null,
      dueDate: null,
    });
    expect(fromForm).toEqual(
      expect.objectContaining({ category: 'other', priority: 'high', dueDate: null }),
    );
    await deleteTask(owner, fromForm.id);
    await expect(createTask(viewer, { title: 'No puedo' })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await setTaskStatus(owner, t.id, { status: 'completed' });
    expect(await listTasks(owner)).toHaveLength(0);
    expect(await listTasks(owner, { status: 'completed' })).toHaveLength(1);
    await setTaskStatus(owner, t.id, { status: 'pending' });
    await deleteTask(owner, t.id);
    expect(await listTasks(owner, { status: 'all' })).toHaveLength(0);
  });

  it('automáticas: se crean desde los módulos, no se cierran a mano y se cierran solas', async () => {
    const p = await createPerson(owner, {
      firstName: 'Ana',
      lastName: 'Pérez',
      email: 'ana@ws.test',
    });
    const a = await createAsset(owner, { name: 'CRM', type: 'application', inAccessMatrix: true });
    let res = await syncAutomatedTasks(owner.db, owner.organization.id);
    expect(res.created).toBe(1); // activo incompleto
    res = await syncAutomatedTasks(owner.db, owner.organization.id);
    expect(res.created).toBe(0); // idempotente

    const [auto] = await listTasks(owner);
    expect(auto).toEqual(expect.objectContaining({ automated: true, category: 'assets' }));
    await expect(setTaskStatus(owner, auto!.id, { status: 'completed' })).rejects.toMatchObject({
      message: 'automated_task_closes_itself',
    });
    await expect(updateTask(owner, auto!.id, { title: 'Otro' })).rejects.toMatchObject({
      message: 'automated_task_readonly',
    });
    await updateTask(owner, auto!.id, { priority: 'very_high' }); // reasignar/priorizar sí

    await updateAsset(owner, a.id, {
      classification: 'internal',
      criticality: 'low',
      ownerPersonId: p.id,
    });
    // Baja con acceso activo → tarea muy alta.
    await grantAccess(owner, {
      personId: p.id,
      systemAssetId: a.id,
      role: 'Admin',
      evidenceUrl: 'https://t.example.com/1',
    });
    await terminatePerson(owner, p.id, { terminationDate: '2026-11-30' });
    res = await syncAutomatedTasks(owner.db, owner.organization.id);
    expect(res).toEqual({ created: 1, completed: 1, reopened: 0 });
    const tasks = await listTasks(owner);
    expect(tasks.map((t) => t.title)).toEqual(['Revocar acceso de Ana Pérez a CRM']);
  });
});

describe('Primeros pasos, Centro de mando, Empresa y Plan', () => {
  it('primeros pasos se marcan solos y a mano', async () => {
    let ob = await getOnboarding(owner);
    expect(ob.steps.find((s) => s.key === 'add-staff')?.completedBy).toBe('auto');
    await completeOnboardingStep(owner, 'company-profile');
    ob = await getOnboarding(owner);
    expect(ob.steps.find((s) => s.key === 'company-profile')?.completedBy).toBe('manual');
    await expect(completeOnboardingStep(owner, 'no-existe')).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(getOnboarding(viewer)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('el Centro de mando coincide con Implementación y Cumplimiento', async () => {
    await getImplementationOverview(owner);
    const [cc, comp, impl] = [
      await getCommandCenter(owner),
      await getComplianceOverview(owner),
      await getImplementationOverview(owner),
    ];
    expect(cc.compliance.controls).toEqual(comp.controlsScore);
    expect(cc.implementation).toEqual(impl.progress);
    expect(cc.tasks).toEqual(expect.objectContaining({ pending: 1, urgent: 1 }));
    expect(cc.matrices.access.withIssues).toBe(1);
    expect(cc.team).toEqual({ members: 2, activeStaff: 0, inactiveStaff: 1 });
    // Por ahora solo se muestra la norma principal (ISO/IEC 27001).
    expect(cc.frameworks.map((f) => f.key)).toEqual(['nmx-27001']);
  });

  it('empresa: zona horaria válida, comité solo con personas activas', async () => {
    await expect(updateCompany(owner, { timezone: 'Marte/Olympus' })).rejects.toThrow();
    await expect(updateCompany(viewer, { name: 'X' })).rejects.toMatchObject({ code: 'forbidden' });
    const org = await updateCompany(owner, {
      name: 'Workspace SpA',
      timezone: 'America/Mexico_City',
    });
    expect(org.timezone).toBe('America/Mexico_City');
    const ana = await prisma.person.findFirstOrThrow({ where: { email: 'ana@ws.test' } });
    await expect(
      addCommitteeMember(owner, { personId: ana.id, roleInCommittee: 'Presidente' }),
    ).rejects.toMatchObject({
      message: 'person_not_found',
    });
    const beto = await createPerson(owner, {
      firstName: 'Beto',
      lastName: 'Soto',
      email: 'beto@ws.test',
    });
    await addCommitteeMember(owner, { personId: beto.id, roleInCommittee: 'Oficial de seguridad' });
    expect(
      (await getOnboarding(owner)).steps.find((s) => s.key === 'security-committee')?.done,
    ).toBe(true);
  });

  it('plan: límites, solo la norma principal visible y «Contáctanos» sigue registrando', async () => {
    const p = await getPlanOverview(owner);
    expect(p.plan?.key).toBe('starter');
    expect(p.limits.domains).toEqual({ used: 0, max: 1 });
    expect(p.frameworks.map((f) => f.key)).toEqual(['nmx-27001']);
    // Las normas ocultas siguen existiendo; la solicitud de contacto se registra igual.
    const pci = await prisma.framework.findUniqueOrThrow({ where: { key: 'pci-dss' } });
    await requestFramework(viewer, { frameworkId: pci.id, message: 'Nos interesa PCI' });
    expect(await prisma.lead.count({ where: { frameworkId: pci.id } })).toBe(1);
  });
});
