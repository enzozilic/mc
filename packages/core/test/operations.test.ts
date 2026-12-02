import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { forTenant } from '@atalaya/db';
import { createOrgWithOwner, createTestPrisma, resetDatabase } from '@atalaya/db/testing';
import { seedBaseTrainings, seedNmxCatalog, seedPlatform } from '@atalaya/db/seed';
import {
  addFinding,
  createAsset,
  createIncident,
  createPentest,
  createPerson,
  createSimplePdf,
  cvssSeverity,
  getComplianceOverview,
  getTrainingByToken,
  gradeQuiz,
  ingestIncidents,
  isCvssVector,
  launchTrainingCampaign,
  relaunchRecurringCampaigns,
  listTasks,
  listTrainings,
  parseQuizText,
  planIncidentTransition,
  recomputeCompliance,
  setFindingStatus,
  submitTrainingQuiz,
  syncAutomatedTasks,
  transitionIncident,
  updateIncident,
  updatePentest,
  type RequestContext,
} from '../src';

describe('reglas puras de la Fase 7', () => {
  it('corrige el cuestionario en el servidor', () => {
    const qs = [
      { id: 'a', correctIndex: 1, options: ['x', 'y'] },
      { id: 'b', correctIndex: 0, options: ['x', 'y', 'z'] },
    ];
    expect(gradeQuiz(qs, { a: 1, b: 0 }, 80)).toEqual({
      correct: 2,
      total: 2,
      score: 100,
      passed: true,
    });
    expect(gradeQuiz(qs, { a: 1, b: 9 }, 80)).toEqual({
      correct: 1,
      total: 2,
      score: 50,
      passed: false,
    });
    expect(gradeQuiz(qs, {}, 0).passed).toBe(true);
    expect(gradeQuiz([], {}, 0).passed).toBe(false);
  });

  it('cuestionario en texto plano', () => {
    const ok = parseQuizText('¿Qué haces?\n* Reporto\n- Hago clic\n\n¿Bloqueas?\n- No\n* Sí\n');
    expect(ok.errors).toEqual([]);
    expect(ok.questions.map((q) => q.correctIndex)).toEqual([0, 1]);
    expect(parseQuizText('¿X?\n- a\n- b').errors[0]).toMatch(/marca la opción correcta/);
    expect(parseQuizText('¿X?\n* a\n* b').errors[0]).toMatch(/solo una/);
    expect(parseQuizText('').errors[0]).toMatch(/al menos una/);
  });

  it('incidentes: solo avanzan y cerrar exige lecciones', () => {
    expect(planIncidentTransition('detected', 'contained', null)).toEqual({ ok: true });
    expect(planIncidentTransition('contained', 'analyzing', null)).toEqual({
      ok: false,
      reason: 'invalid_transition',
    });
    expect(planIncidentTransition('eradicated', 'closed', 'corto')).toEqual({
      ok: false,
      reason: 'lessons_required',
    });
    expect(
      planIncidentTransition('eradicated', 'closed', 'Rotamos credenciales y activamos MFA'),
    ).toEqual({ ok: true });
  });

  it('CVSS: severidad por puntaje y vector válido', () => {
    expect([0, 3.9, 4, 6.9, 7, 8.9, 9, 10].map(cvssSeverity)).toEqual([
      'info',
      'low',
      'medium',
      'medium',
      'high',
      'high',
      'critical',
      'critical',
    ]);
    expect(() => cvssSeverity(11)).toThrow();
    expect(isCvssVector('CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H')).toBe(true);
    expect(isCvssVector('AV:N/AC:L')).toBe(false);
  });

  it('PDF válido con acentos (Latin-1) y paréntesis escapados', () => {
    const pdf = createSimplePdf([{ text: 'Capacitación (2026)', x: 'center', y: 300, size: 12 }]);
    const s = Buffer.from(pdf).toString('latin1');
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s).toContain('Capacitaci\xf3n \\(2026\\)');
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
    const xref = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(xref, xref + 4)).toBe('xref');
  });
});

const prisma = createTestPrisma();
afterAll(() => prisma.$disconnect());
let owner: RequestContext;

beforeAll(async () => {
  await resetDatabase(prisma);
  await seedPlatform(prisma);
  await seedNmxCatalog(prisma, () => {});
  await seedBaseTrainings(prisma);
  const { user, org, membership } = await createOrgWithOwner(prisma, 'Ops');
  owner = {
    user: { ...user, isPlatformAdmin: false },
    organization: { id: org.id, name: org.name, slug: org.slug, timezone: 'UTC' },
    membership: { id: membership.id, role: 'owner' },
    db: forTenant({ organizationId: org.id, userId: user.id }, prisma),
  };
}, 120_000);

const evidence = async (code: string) => {
  await recomputeCompliance(owner.db, owner.organization.id);
  const ov = await getComplianceOverview(owner);
  return [...ov.themes, ...ov.sections].flatMap((g) => g.items).find((i) => i.code === code)!;
};

describe('Capacitaciones', () => {
  it('campaña → correo con enlace único → cuestionario sin respuestas → certificado y evidencia', async () => {
    const people = [];
    for (const n of ['ana', 'beto']) {
      people.push(
        await createPerson(owner, { firstName: n, lastName: 'Test', email: `${n}@ops.test` }),
      );
    }
    const { trainings } = await listTrainings(owner);
    const base = trainings.find((t) => t.organizationId === null)!;
    expect(base._count.questions).toBe(5);

    const { assigned } = await launchTrainingCampaign(owner, {
      trainingId: base.id,
      name: 'Anual 2026',
      dueAt: '2026-01-01',
    });
    expect(assigned).toBe(2);
    const events = await prisma.domainEvent.findMany({ where: { type: 'training.assigned' } });
    expect(events).toHaveLength(2);
    const tokens = events.map((e) => (e.payload as { token: string }).token);
    const stored = await prisma.trainingAssignment.findMany();
    expect(stored.every((a) => !tokens.includes(a.tokenHash))).toBe(true); // solo el hash

    const view = await getTrainingByToken(prisma, tokens[0]!);
    expect(view?.questions).toHaveLength(5);
    expect(JSON.stringify(view)).not.toContain('correctIndex');
    expect(await getTrainingByToken(prisma, 'x'.repeat(30))).toBeNull();

    const qs = await prisma.quizQuestion.findMany({ where: { trainingId: base.id } });
    const wrong = Object.fromEntries(
      qs.map((q) => [q.id, (q.correctIndex + 1) % (q.options as string[]).length]),
    );
    const right = Object.fromEntries(qs.map((q) => [q.id, q.correctIndex]));
    const store = async (_org: string, _name: string, pdf: Uint8Array) => ({
      storageKey: `cert/${Math.random()}`,
      sizeBytes: pdf.length,
      sha256: 'c'.repeat(64),
    });

    expect(await submitTrainingQuiz(prisma, tokens[0]!, wrong, store)).toEqual(
      expect.objectContaining({ passed: false, score: 0 }),
    );
    const ok = await submitTrainingQuiz(prisma, tokens[0]!, right, store);
    expect(ok).toEqual(expect.objectContaining({ passed: true, score: 100 }));
    const a = await prisma.trainingAssignment.findFirstOrThrow({ where: { status: 'passed' } });
    expect(a.certificateFileId).not.toBeNull();

    // 1 de 2 personas (50 %) < 90 %: la evidencia de A.6.3 aún no se cumple.
    let a63 = await evidence('A.6.3');
    expect(a63.evidencesMet).toBe(0);
    await submitTrainingQuiz(prisma, tokens[1]!, right, store);
    a63 = await evidence('A.6.3');
    expect(a63.evidencesMet).toBe(1);

    // Campaña vencida con todos aprobados: no genera tarea.
    await syncAutomatedTasks(owner.db, owner.organization.id);
    expect(await listTasks(owner, { category: 'trainings' })).toHaveLength(0);
  });
});

describe('Incidentes', () => {
  it('código, línea de tiempo, lecciones y tarea sin responsable', async () => {
    const asset = await createAsset(owner, { name: 'Servidor web', type: 'hardware' });
    const inc = await createIncident(owner, {
      title: 'Phishing a finanzas',
      severity: 'high',
      assetIds: [asset.id],
    });
    expect(inc.code).toBe(`INC1-${new Date().getUTCFullYear()}`);
    await syncAutomatedTasks(owner.db, owner.organization.id);
    expect((await listTasks(owner, { category: 'incidents' })).map((t) => t.priority)).toEqual([
      'high',
    ]);

    await expect(transitionIncident(owner, inc.id, { to: 'closed' })).rejects.toMatchObject({
      message: 'lessons_required',
    });
    await transitionIncident(owner, inc.id, { to: 'contained', note: 'Bloqueado el remitente' });
    await expect(transitionIncident(owner, inc.id, { to: 'analyzing' })).rejects.toMatchObject({
      message: 'invalid_transition',
    });
    await updateIncident(owner, inc.id, { ownerMembershipId: owner.membership.id });
    await transitionIncident(owner, inc.id, {
      to: 'closed',
      lessonsLearned: 'Reforzar la capacitación anti-phishing',
    });
    const events = await prisma.incidentEvent.findMany({
      where: { incidentId: inc.id },
      orderBy: { at: 'asc' },
    });
    expect(events.map((e) => e.action)).toEqual(['created', 'status:contained', 'status:closed']);
    // Incidente cerrado con lecciones: se cumple la evidencia 5.27-M1.
    expect((await evidence('A.5.27')).evidencesMet).toBeGreaterThanOrEqual(1);
    await syncAutomatedTasks(owner.db, owner.organization.id);
    expect(await listTasks(owner, { category: 'incidents' })).toHaveLength(0);

    const r = await ingestIncidents(owner.db, owner.organization.id, {
      incidents: [{ title: 'Alerta EDR', severity: 'medium' }],
    });
    expect(r.codes[0]).toMatch(/^INC2-/);
    const ingested = await prisma.incident.findFirstOrThrow({ where: { title: 'Alerta EDR' } });
    expect(ingested.source).toBe('ingest');
  });
});

describe('Pentesting', () => {
  it('CVSS manda sobre la severidad; hallazgo abierto bloquea la evidencia y crea tarea', async () => {
    const p = await createPentest(owner, {
      name: 'Pentest externo 2026',
      provider: 'Acme Sec',
      endDate: new Date().toISOString().slice(0, 10),
    });
    await expect(addFinding(owner, p.id, { title: 'Sin severidad' })).rejects.toThrow();
    await expect(
      addFinding(owner, p.id, { title: 'Vector malo', cvssScore: 5, cvssVector: 'nope' }),
    ).rejects.toThrow();
    const f = await addFinding(owner, p.id, {
      title: 'SQLi en login',
      cvssScore: 9.8,
      severity: 'low',
      cvssVector: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H',
    });
    expect(f.severity).toBe('critical');
    await updatePentest(owner, p.id, { status: 'reported' });
    let a88 = await evidence('A.8.8');
    const a829 = await evidence('A.8.29');
    expect(a829.evidencesMet).toBeGreaterThanOrEqual(1);
    const before = a88.evidencesMet;
    await syncAutomatedTasks(owner.db, owner.organization.id);
    expect(
      (await listTasks(owner, { category: 'pentest' })).map((t) => [t.title, t.priority]),
    ).toEqual([['Remediar hallazgo: SQLi en login', 'very_high']]);
    await setFindingStatus(owner, f.id, { status: 'retest_passed' });
    a88 = await evidence('A.8.8');
    expect(a88.evidencesMet).toBe(before + 1);
    await syncAutomatedTasks(owner.db, owner.organization.id);
    expect(await listTasks(owner, { category: 'pentest' })).toHaveLength(0);
  });

  it('campañas recurrentes: se relanzan una vez por periodo', async () => {
    const { trainings } = await listTrainings(owner);
    const base = trainings.find((t) => t.organizationId === null)!;
    const { campaign } = await launchTrainingCampaign(owner, {
      trainingId: base.id,
      name: 'Concientización',
      recurrence: 'quarterly',
    });
    const db = owner.db;
    const orgId = owner.organization.id;
    expect((await relaunchRecurringCampaigns(db, orgId, new Date())).launched).toBe(0);
    const later = new Date(campaign.createdAt.getTime() + 95 * 86_400_000);
    expect((await relaunchRecurringCampaigns(db, orgId, later)).launched).toBe(1);
    expect((await relaunchRecurringCampaigns(db, orgId, later)).launched).toBe(0);
    const all = await prisma.trainingCampaign.findMany({
      where: { organizationId: orgId, name: { startsWith: 'Concientización' } },
      orderBy: { createdAt: 'asc' },
    });
    expect(all).toHaveLength(2);
    expect(all[0]!.recurrence).toBeNull();
    expect(all[1]!.name).toMatch(/^Concientización \(\d{4}-\d{2}\)$/);
    expect(JSON.parse(all[1]!.recurrence!)).toEqual({ every: 'quarterly' });
  });
});
