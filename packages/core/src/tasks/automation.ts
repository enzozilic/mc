/**
 * Tareas automáticas (funciones puras). Cada módulo de origen expone su estado;
 * de él se derivan las tareas que DEBERÍAN existir. La sincronización crea las que
 * faltan y cierra solas las que ya no aplican (no se pueden cerrar a mano).
 */

export type TaskCategory =
  | 'staff'
  | 'members'
  | 'documents'
  | 'access'
  | 'assets'
  | 'risks'
  | 'app_security'
  | 'domains'
  | 'devices'
  | 'cloud'
  | 'pentest'
  | 'incidents'
  | 'trainings'
  | 'other';

export type Priority = 'very_high' | 'high' | 'medium' | 'low' | 'very_low';

export interface DesiredTask {
  /** Clave estable del hallazgo: `${sourceType}:${sourceId}:${kind}`. */
  key: string;
  sourceType: string;
  sourceId: string;
  category: TaskCategory;
  priority: Priority;
  title: string;
  description?: string;
  dueDate?: Date | null;
}

export interface AutomationSnapshot {
  documents: {
    id: string;
    name: string;
    status: 'draft' | 'approved' | 'expiring' | 'expired';
    expiresAt: Date | null;
  }[];
  assets: { id: string; code: string; name: string; gaps: string[] }[];
  risks: {
    id: string;
    code: string;
    name: string;
    gaps: string[];
    treatmentDueDate: Date | null;
    residualLevel: string | null;
  }[];
  accessGrants: { id: string; personName: string; systemName: string; issues: string[] }[];
  accessReviews: {
    id: string;
    name: string;
    status: 'open' | 'closed';
    dueAt: Date;
    pending: number;
  }[];
  /** Fase 7 (opcionales para compatibilidad). */
  overdueTrainingCampaigns?: { id: string; name: string; pending: number; dueAt: Date }[];
  openFindings?: { id: string; title: string; severity: string; project: string }[];
  incidentsWithoutOwner?: { id: string; code: string; title: string; severity: string }[];
  /** Resultados de monitoreo en falla (por objetivo). Opcional para compatibilidad. */
  failingChecks?: {
    id: string;
    title: string;
    provider: string;
    targetRef: string;
    severity: string;
  }[];
}

const CHECK_CATEGORY: Record<string, TaskCategory> = {
  domains: 'domains',
  mdm: 'devices',
  aws: 'cloud',
  azure: 'cloud',
  gcp: 'cloud',
};
const SEVERITY_PRIORITY: Record<string, Priority> = {
  critical: 'very_high',
  high: 'high',
  medium: 'medium',
  low: 'low',
  info: 'very_low',
};

const key = (sourceType: string, sourceId: string, kind: string) =>
  `${sourceType}:${sourceId}:${kind}`;

/** Tareas que deberían estar abiertas según el estado actual. */
export function desiredAutomatedTasks(s: AutomationSnapshot, now = new Date()): DesiredTask[] {
  const out: DesiredTask[] = [];
  const add = (t: Omit<DesiredTask, 'key'> & { kind: string }) => {
    const { kind, ...rest } = t;
    out.push({ key: key(t.sourceType, t.sourceId, kind), ...rest });
  };

  for (const d of s.documents) {
    if (d.status === 'expired') {
      add({
        kind: 'expired',
        sourceType: 'document',
        sourceId: d.id,
        category: 'documents',
        priority: 'high',
        title: `Documento vencido: ${d.name}`,
        description: 'Sube una nueva versión o usa «Mantener documentación».',
      });
    } else if (d.status === 'expiring') {
      add({
        kind: 'expiring',
        sourceType: 'document',
        sourceId: d.id,
        category: 'documents',
        priority: 'medium',
        title: `Documento por vencer: ${d.name}`,
        description: 'Revísalo antes del vencimiento.',
        dueDate: d.expiresAt,
      });
    }
  }
  for (const a of s.assets) {
    if (a.gaps.length > 0) {
      add({
        kind: 'incomplete',
        sourceType: 'asset',
        sourceId: a.id,
        category: 'assets',
        priority: 'low',
        title: `Completar activo ${a.code} ${a.name}`,
        description: `Falta: ${a.gaps.join(', ')}`,
      });
    }
  }
  for (const r of s.risks) {
    if (r.gaps.length > 0) {
      add({
        kind: 'incomplete',
        sourceType: 'risk',
        sourceId: r.id,
        category: 'risks',
        priority: 'medium',
        title: `Completar riesgo ${r.code} ${r.name}`,
        description: `Falta: ${r.gaps.join(', ')}`,
      });
    }
    if (
      r.treatmentDueDate &&
      r.treatmentDueDate.getTime() < now.getTime() &&
      r.residualLevel !== 'low'
    ) {
      add({
        kind: 'treatment_overdue',
        sourceType: 'risk',
        sourceId: r.id,
        category: 'risks',
        priority: 'high',
        title: `Tratamiento vencido: ${r.code} ${r.name}`,
        dueDate: r.treatmentDueDate,
      });
    }
  }
  for (const g of s.accessGrants) {
    if (g.issues.includes('incomplete_offboarding')) {
      add({
        kind: 'offboarding',
        sourceType: 'access_grant',
        sourceId: g.id,
        category: 'access',
        priority: 'very_high',
        title: `Revocar acceso de ${g.personName} a ${g.systemName}`,
        description: 'La persona fue dada de baja y su acceso sigue activo.',
      });
    }
    if (
      g.issues.includes('missing_grant_evidence') ||
      g.issues.includes('missing_revocation_evidence')
    ) {
      add({
        kind: 'evidence',
        sourceType: 'access_grant',
        sourceId: g.id,
        category: 'access',
        priority: 'medium',
        title: `Evidencia faltante: ${g.personName} en ${g.systemName}`,
      });
    }
  }
  for (const c of s.accessReviews) {
    if (c.status === 'open' && c.pending > 0) {
      const overdue = c.dueAt.getTime() < now.getTime();
      add({
        kind: overdue ? 'overdue' : 'pending',
        sourceType: 'access_review',
        sourceId: c.id,
        category: 'access',
        priority: overdue ? 'high' : 'medium',
        title: `${overdue ? 'Revisión de accesos vencida' : 'Revisión de accesos pendiente'}: ${c.name}`,
        description: `${c.pending} accesos sin revisar.`,
        dueDate: c.dueAt,
      });
    }
  }
  for (const c of s.overdueTrainingCampaigns ?? []) {
    add({
      kind: 'overdue',
      sourceType: 'training_campaign',
      sourceId: c.id,
      category: 'trainings',
      priority: 'medium',
      title: `Capacitación vencida: ${c.name}`,
      description: `${c.pending} personas sin aprobar.`,
      dueDate: c.dueAt,
    });
  }
  for (const f of s.openFindings ?? []) {
    add({
      kind: 'open',
      sourceType: 'pentest_finding',
      sourceId: f.id,
      category: 'pentest',
      priority: SEVERITY_PRIORITY[f.severity] ?? 'medium',
      title: `Remediar hallazgo: ${f.title}`,
      description: `Pentest: ${f.project}`,
    });
  }
  for (const i of s.incidentsWithoutOwner ?? []) {
    add({
      kind: 'no_owner',
      sourceType: 'incident',
      sourceId: i.id,
      category: 'incidents',
      priority: SEVERITY_PRIORITY[i.severity] ?? 'medium',
      title: `Asignar responsable al incidente ${i.code}: ${i.title}`,
    });
  }
  for (const c of s.failingChecks ?? []) {
    const target = c.targetRef.replace(/^[a-z_]+:/, '');
    add({
      kind: 'fail',
      sourceType: 'check',
      sourceId: c.id,
      category: CHECK_CATEGORY[c.provider] ?? 'app_security',
      priority: SEVERITY_PRIORITY[c.severity] ?? 'medium',
      title: `${c.title}${target ? ` (${target})` : ''}`,
    });
  }
  return out;
}

export interface ExistingAutomatedTask {
  id: string;
  sourceType: string | null;
  sourceId: string | null;
  /** El tipo de hallazgo se guarda en sourceType como `tipo#kind` para distinguirlos. */
  status: 'pending' | 'completed';
}

/** Clave guardada en BD: sourceType = `${sourceType}#${kind}`. */
export function storedKey(t: {
  sourceType: string | null;
  sourceId: string | null;
}): string | null {
  if (!t.sourceType || !t.sourceId) return null;
  const [type, kind] = t.sourceType.split('#');
  return kind ? key(type!, t.sourceId, kind) : null;
}

export function storedSourceType(d: DesiredTask): string {
  return `${d.sourceType}#${d.key.split(':').pop()}`;
}

export interface TaskSyncPlan {
  create: DesiredTask[];
  /** Pendientes que ya no aplican: se cierran solas. */
  complete: string[];
  /** Cerradas cuyo hallazgo volvió: se reabren. */
  reopen: string[];
}

export function planTaskSync(
  desired: readonly DesiredTask[],
  existing: readonly ExistingAutomatedTask[],
): TaskSyncPlan {
  const want = new Map(desired.map((d) => [d.key, d]));
  const byKey = new Map<string, ExistingAutomatedTask>();
  for (const e of existing) {
    const k = storedKey(e);
    if (!k) continue;
    // Si hay varias (historial), manda la pendiente.
    const prev = byKey.get(k);
    if (!prev || e.status === 'pending') byKey.set(k, e);
  }
  const plan: TaskSyncPlan = { create: [], complete: [], reopen: [] };
  for (const [k, d] of want) {
    const e = byKey.get(k);
    if (!e) plan.create.push(d);
    else if (e.status === 'completed') plan.reopen.push(e.id);
  }
  for (const [k, e] of byKey) {
    if (!want.has(k) && e.status === 'pending') plan.complete.push(e.id);
  }
  return plan;
}

export function addDaysUtc(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

export function isOverdue(t: { status: string; dueDate: Date | null }, now = new Date()): boolean {
  if (t.status !== 'pending' || !t.dueDate) return false;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return t.dueDate.getTime() < today;
}
