/**
 * Flujo de 7 pasos de cada actividad de Implementación (máquina de estados pura).
 *
 *  1 Comenzar · 2 Elaborar · 3 Revisión del consultor · 4 Corregir ·
 *  5 Aprobación · 6 Subir el documento final · 7 Comunicar
 */
import type { Permission } from '../rbac';

export const ACTIVITY_STATES = [
  'not_started',
  'drafting',
  'in_consultant_review',
  'changes_requested',
  'in_approval',
  'awaiting_final_upload',
  'communicating',
  'done',
] as const;
export type ActivityState = (typeof ACTIVITY_STATES)[number];

export const ACTIVITY_STEPS = [
  { number: 1, key: 'start' },
  { number: 2, key: 'draft' },
  { number: 3, key: 'consultantReview' },
  { number: 4, key: 'correct' },
  { number: 5, key: 'approval' },
  { number: 6, key: 'finalUpload' },
  { number: 7, key: 'communicate' },
] as const;
export const TOTAL_STEPS = ACTIVITY_STEPS.length;

export type ActivityAction =
  | 'start'
  | 'submit_for_review'
  | 'request_changes'
  | 'approve_review'
  | 'resubmit'
  | 'approve'
  | 'reject'
  | 'upload_final'
  | 'mark_communicated'
  | 'reopen';

interface TransitionDef {
  from: readonly ActivityState[];
  to: ActivityState;
  permission: Permission;
  /** Exige una nota (motivo del rechazo o de los cambios pedidos). */
  requiresNote?: boolean;
  /** Exige el documento final (solo `upload_final`, lo valida el servicio). */
  requiresFinalDocument?: boolean;
}

export const TRANSITIONS: Record<ActivityAction, TransitionDef> = {
  start: { from: ['not_started'], to: 'drafting', permission: 'sgsi:write' },
  submit_for_review: { from: ['drafting'], to: 'in_consultant_review', permission: 'sgsi:write' },
  request_changes: {
    from: ['in_consultant_review'],
    to: 'changes_requested',
    permission: 'activities:review',
    requiresNote: true,
  },
  approve_review: {
    from: ['in_consultant_review'],
    to: 'in_approval',
    permission: 'activities:review',
  },
  resubmit: { from: ['changes_requested'], to: 'in_consultant_review', permission: 'sgsi:write' },
  approve: { from: ['in_approval'], to: 'awaiting_final_upload', permission: 'activities:approve' },
  reject: {
    from: ['in_approval'],
    to: 'changes_requested',
    permission: 'activities:approve',
    requiresNote: true,
  },
  upload_final: {
    from: ['awaiting_final_upload'],
    to: 'communicating',
    permission: 'sgsi:write',
    requiresFinalDocument: true,
  },
  mark_communicated: { from: ['communicating'], to: 'done', permission: 'sgsi:write' },
  reopen: { from: ['done'], to: 'drafting', permission: 'activities:approve', requiresNote: true },
};

export type TransitionError =
  'invalid_transition' | 'activity_disabled' | 'note_required' | 'final_document_required';

export type TransitionResult =
  { ok: true; to: ActivityState; permission: Permission } | { ok: false; reason: TransitionError };

export function planTransition(input: {
  state: ActivityState;
  action: ActivityAction;
  disabled?: boolean;
  note?: string | null;
  hasFinalDocument?: boolean;
}): TransitionResult {
  const def = TRANSITIONS[input.action];
  if (input.disabled) return { ok: false, reason: 'activity_disabled' };
  if (!def.from.includes(input.state)) return { ok: false, reason: 'invalid_transition' };
  if (def.requiresNote && !input.note?.trim()) return { ok: false, reason: 'note_required' };
  if (def.requiresFinalDocument && !input.hasFinalDocument) {
    return { ok: false, reason: 'final_document_required' };
  }
  return { ok: true, to: def.to, permission: def.permission };
}

/** Acciones posibles desde un estado (la UI filtra además por permiso). */
export function availableActions(state: ActivityState): ActivityAction[] {
  return (Object.keys(TRANSITIONS) as ActivityAction[]).filter((a) =>
    TRANSITIONS[a].from.includes(state),
  );
}

/**
 * Pasos completados por estado. "Corregir" (4) cuenta como hecho al pasar a aprobación,
 * haya o no habido correcciones; al volver a `changes_requested` se queda en 3.
 */
const COMPLETED_STEPS: Record<ActivityState, number> = {
  not_started: 0,
  drafting: 1,
  in_consultant_review: 2,
  changes_requested: 3,
  in_approval: 4,
  awaiting_final_upload: 5,
  communicating: 6,
  done: 7,
};

/** Paso en curso (1–7), o null si está terminada. */
export function currentStep(state: ActivityState): number | null {
  if (state === 'done') return null;
  if (state === 'in_consultant_review') return 3;
  return COMPLETED_STEPS[state] + 1;
}

export function completedSteps(state: ActivityState): number {
  return COMPLETED_STEPS[state];
}

export interface ActivityProgressInput {
  state: ActivityState;
  disabled?: boolean;
}

export interface ActivityProgress {
  /** Actividades terminadas / actividades habilitadas. */
  done: number;
  total: number;
  /** Pasos completados / pasos posibles (7 por actividad habilitada). */
  stepsDone: number;
  stepsTotal: number;
  /** Porcentaje 0–100 por pasos, redondeado hacia abajo (nunca 100 si falta algo). */
  percent: number;
}

/**
 * Única función de progreso de actividades: la usan fase, norma y Centro de mando
 * (ARCHITECTURE §6), así nunca se contradicen.
 */
export function activityProgress(activities: readonly ActivityProgressInput[]): ActivityProgress {
  const enabled = activities.filter((a) => !a.disabled);
  const stepsDone = enabled.reduce((n, a) => n + COMPLETED_STEPS[a.state], 0);
  const stepsTotal = enabled.length * TOTAL_STEPS;
  return {
    done: enabled.filter((a) => a.state === 'done').length,
    total: enabled.length,
    stepsDone,
    stepsTotal,
    percent: stepsTotal === 0 ? 0 : Math.floor((stepsDone / stepsTotal) * 100),
  };
}
