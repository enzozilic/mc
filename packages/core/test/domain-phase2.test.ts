import { describe, expect, it } from 'vitest';
import {
  activityProgress,
  ACTIVITY_STATES,
  addMonthsUtc,
  availableActions,
  complianceScore,
  computeExpiry,
  currentStep,
  deriveMappedStatus,
  documentStatus,
  emptyFacts,
  evaluateControl,
  evaluateEvidence,
  nextVersionLabel,
  planTransition,
  type ActivityAction,
  type ActivityState,
  type EvidenceRequirementInput,
} from '../src';

const NOW = new Date('2026-06-15T12:00:00Z');
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000);

describe('flujo de 7 pasos', () => {
  const happyPath: [ActivityAction, ActivityState][] = [
    ['start', 'drafting'],
    ['submit_for_review', 'in_consultant_review'],
    ['request_changes', 'changes_requested'],
    ['resubmit', 'in_consultant_review'],
    ['approve_review', 'in_approval'],
    ['approve', 'awaiting_final_upload'],
    ['upload_final', 'communicating'],
    ['mark_communicated', 'done'],
  ];

  it('recorre el flujo completo', () => {
    let state: ActivityState = 'not_started';
    for (const [action, to] of happyPath) {
      const r = planTransition({ state, action, note: 'ok', hasFinalDocument: true });
      expect(r, action).toEqual(expect.objectContaining({ ok: true, to }));
      if (r.ok) state = r.to;
    }
    expect(state).toBe('done');
  });

  it('rechaza transiciones fuera de orden', () => {
    expect(planTransition({ state: 'not_started', action: 'approve' })).toEqual({
      ok: false,
      reason: 'invalid_transition',
    });
    expect(
      planTransition({ state: 'drafting', action: 'upload_final', hasFinalDocument: true }).ok,
    ).toBe(false);
  });

  it('exige nota al pedir cambios o rechazar', () => {
    expect(planTransition({ state: 'in_consultant_review', action: 'request_changes' })).toEqual({
      ok: false,
      reason: 'note_required',
    });
    expect(planTransition({ state: 'in_approval', action: 'reject', note: '  ' })).toEqual({
      ok: false,
      reason: 'note_required',
    });
  });

  it('exige el documento final para el paso 6', () => {
    expect(planTransition({ state: 'awaiting_final_upload', action: 'upload_final' })).toEqual({
      ok: false,
      reason: 'final_document_required',
    });
  });

  it('las actividades deshabilitadas no avanzan', () => {
    expect(planTransition({ state: 'not_started', action: 'start', disabled: true })).toEqual({
      ok: false,
      reason: 'activity_disabled',
    });
  });

  it('el consultor revisa y la dirección aprueba', () => {
    const review = planTransition({ state: 'in_consultant_review', action: 'approve_review' });
    const approve = planTransition({ state: 'in_approval', action: 'approve' });
    expect(review.ok && review.permission).toBe('activities:review');
    expect(approve.ok && approve.permission).toBe('activities:approve');
  });

  it('cada estado tiene al menos una acción salvo ninguno', () => {
    for (const s of ACTIVITY_STATES) expect(availableActions(s).length, s).toBeGreaterThan(0);
  });

  it('paso actual', () => {
    expect(currentStep('not_started')).toBe(1);
    expect(currentStep('in_consultant_review')).toBe(3);
    expect(currentStep('changes_requested')).toBe(4);
    expect(currentStep('communicating')).toBe(7);
    expect(currentStep('done')).toBeNull();
  });
});

describe('activityProgress', () => {
  it('excluye deshabilitadas y nunca muestra 100 % con algo pendiente', () => {
    const p = activityProgress([
      { state: 'done' },
      { state: 'done' },
      { state: 'communicating' },
      { state: 'not_started', disabled: true },
    ]);
    expect(p).toEqual({ done: 2, total: 3, stepsDone: 20, stepsTotal: 21, percent: 95 });
  });

  it('vacío = 0 %', () => {
    expect(activityProgress([]).percent).toBe(0);
  });
});

describe('vigencia de documentos', () => {
  it('suma meses ajustando fin de mes', () => {
    expect(addMonthsUtc(new Date('2026-01-31T00:00:00Z'), 1).toISOString()).toBe(
      '2026-02-28T00:00:00.000Z',
    );
    expect(computeExpiry(new Date('2026-03-10T00:00:00Z')).toISOString()).toBe(
      '2027-03-10T00:00:00.000Z',
    );
    expect(() => computeExpiry(NOW, 0)).toThrow();
  });

  it('estado según aprobación y vencimiento', () => {
    expect(documentStatus({ approvedAt: null, expiresAt: days(100) }, NOW)).toBe('draft');
    expect(documentStatus({ approvedAt: NOW, expiresAt: days(100) }, NOW)).toBe('approved');
    expect(documentStatus({ approvedAt: NOW, expiresAt: days(30) }, NOW)).toBe('expiring');
    expect(documentStatus({ approvedAt: NOW, expiresAt: days(0) }, NOW)).toBe('expired');
  });

  it('etiquetas de versión', () => {
    expect(nextVersionLabel(null)).toBe('1.0');
    expect(nextVersionLabel('1.9')).toBe('1.10');
    expect(nextVersionLabel('1.3', true)).toBe('2.0');
  });
});

describe('motor de cumplimiento', () => {
  const ev = (
    id: string,
    sourceType: EvidenceRequirementInput['sourceType'],
    sourceKey: string | null = null,
  ) =>
    ({
      id,
      code: `5.1-${id}`,
      requirementId: 'r1',
      sourceType,
      sourceKey,
    }) as EvidenceRequirementInput;

  it('evidencia de documento: el mejor documento manda', () => {
    const facts = emptyFacts();
    expect(evaluateEvidence(ev('e1', 'document'), facts, NOW).status).toBe('missing');
    facts.documentsByEvidence.set('e1', [
      { id: 'old', approvedAt: days(-400), expiresAt: days(-35) },
      { id: 'new', approvedAt: days(-10), expiresAt: days(355) },
    ]);
    const r = evaluateEvidence(ev('e1', 'document'), facts, NOW);
    expect(r.status).toBe('valid');
    expect(r.sourceId).toBe('new');
  });

  it('documento borrador o vencido no cuenta', () => {
    const facts = emptyFacts();
    facts.documentsByEvidence.set('e1', [{ id: 'd', approvedAt: null, expiresAt: null }]);
    expect(evaluateEvidence(ev('e1', 'document'), facts, NOW).status).toBe('invalid');
  });

  it('matriz, chequeo, capacitación, tarea y manual', () => {
    const facts = emptyFacts();
    facts.matrices.set('matrix:assets.complete', false);
    facts.checks.set('check:domain.hsts', 'pass');
    facts.trainings.set('training:awareness', { completed: 9, inScope: 10, requiredRatio: 0.9 });
    facts.tasks.set('task:x', true);
    facts.manual.set('m1', { approvedAt: days(-1), validUntil: days(-0.5) });
    expect(evaluateEvidence(ev('a', 'matrix', 'matrix:assets.complete'), facts, NOW).status).toBe(
      'invalid',
    );
    expect(evaluateEvidence(ev('b', 'check', 'check:domain.hsts'), facts, NOW).status).toBe(
      'valid',
    );
    expect(evaluateEvidence(ev('c', 'training', 'training:awareness'), facts, NOW).status).toBe(
      'valid',
    );
    expect(evaluateEvidence(ev('d', 'task', 'task:x'), facts, NOW).status).toBe('valid');
    expect(evaluateEvidence(ev('m1', 'manual'), facts, NOW).status).toBe('invalid');
  });

  it('control: cumple, parcial, no cumple, no aplica', () => {
    const facts = emptyFacts();
    facts.checks.set('k1', 'pass');
    facts.checks.set('k2', 'fail');
    const both = [ev('1', 'check', 'k1'), ev('2', 'check', 'k2')];
    expect(evaluateControl('r1', both, facts, { now: NOW })).toEqual(
      expect.objectContaining({ status: 'partial', met: 1, total: 2, missing: ['5.1-2'] }),
    );
    expect(evaluateControl('r1', [both[0]!], facts, { now: NOW }).status).toBe('compliant');
    expect(evaluateControl('r1', [both[1]!], facts, { now: NOW }).status).toBe('non_compliant');
    expect(evaluateControl('r1', [], facts, { now: NOW }).status).toBe('non_compliant');
    expect(evaluateControl('r1', both, facts, { now: NOW, applicable: false }).status).toBe(
      'not_applicable',
    );
  });

  it('% de norma excluye los no aplicables', () => {
    const s = complianceScore(['compliant', 'compliant', 'partial', 'not_applicable']);
    expect(s).toEqual(expect.objectContaining({ applicable: 3, compliant: 2, percent: 66 }));
    expect(complianceScore([]).percent).toBe(0);
  });

  it('normas mapeadas derivan de los controles NMX', () => {
    expect(deriveMappedStatus(['compliant', 'compliant'])).toBe('compliant');
    expect(deriveMappedStatus(['compliant', 'non_compliant'])).toBe('partial');
    expect(deriveMappedStatus(['non_compliant'])).toBe('non_compliant');
    expect(deriveMappedStatus([])).toBe('non_compliant');
    expect(deriveMappedStatus(['not_applicable'])).toBe('not_applicable');
  });
});
