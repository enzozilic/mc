/**
 * Motor de cumplimiento (ARCHITECTURE §6). Funciones puras: reciben hechos ya
 * cargados de la base de datos y devuelven el estado de evidencias y controles.
 */
import { documentStatus } from '../documents/lifecycle';

export type EvidenceSourceType = 'document' | 'matrix' | 'check' | 'training' | 'task' | 'manual';
export type EvidenceStatus = 'valid' | 'expiring' | 'invalid' | 'missing';
export type ControlStatusValue = 'compliant' | 'partial' | 'non_compliant' | 'not_applicable';

export interface EvidenceRequirementInput {
  id: string;
  code: string;
  requirementId: string;
  sourceType: EvidenceSourceType;
  sourceKey: string | null;
}

export interface DocumentFact {
  id: string;
  approvedAt: Date | null;
  expiresAt: Date | null;
}

export interface TrainingFact {
  completed: number;
  inScope: number;
  /** Proporción requerida (0–1). Por defecto 1 (todo el personal en alcance). */
  requiredRatio?: number;
}

/** Hechos de la organización necesarios para evaluar evidencias. */
export interface ComplianceFacts {
  /** Documentos asociados a cada evidencia (DocumentRequirement), por evidenceRequirementId. */
  documentsByEvidence: Map<string, DocumentFact[]>;
  /** Matrices completas, por sourceKey (p. ej. "matrix:assets.complete"). */
  matrices: Map<string, boolean>;
  /** Último resultado de cada chequeo de monitoreo, por sourceKey. */
  checks: Map<string, 'pass' | 'fail' | 'error' | 'skipped'>;
  trainings: Map<string, TrainingFact>;
  /** Tareas cerradas, por sourceKey. */
  tasks: Map<string, boolean>;
  /** Registros manuales aprobados, por evidenceRequirementId (con vencimiento opcional). */
  manual: Map<string, { approvedAt: Date; validUntil: Date | null }>;
}

export function emptyFacts(): ComplianceFacts {
  return {
    documentsByEvidence: new Map(),
    matrices: new Map(),
    checks: new Map(),
    trainings: new Map(),
    tasks: new Map(),
    manual: new Map(),
  };
}

export interface EvidenceEvaluation {
  evidenceRequirementId: string;
  code: string;
  status: EvidenceStatus;
  sourceId: string | null;
  validUntil: Date | null;
}

const RANK: Record<EvidenceStatus, number> = { valid: 3, expiring: 2, invalid: 1, missing: 0 };

export function evaluateEvidence(
  ev: EvidenceRequirementInput,
  facts: ComplianceFacts,
  now = new Date(),
): EvidenceEvaluation {
  const base = { evidenceRequirementId: ev.id, code: ev.code, sourceId: null, validUntil: null };
  const key = ev.sourceKey ?? '';
  // Evidencia cargada y aprobada para este requisito (capturas, registros): cumple
  // cualquiera sea el tipo de fuente mientras esté vigente (D-38).
  const uploaded = facts.manual.get(ev.id);
  if (
    ev.sourceType !== 'manual' &&
    uploaded &&
    (!uploaded.validUntil || uploaded.validUntil.getTime() > now.getTime())
  ) {
    return { ...base, status: 'valid', sourceId: 'manual', validUntil: uploaded.validUntil };
  }
  switch (ev.sourceType) {
    case 'document': {
      const docs = facts.documentsByEvidence.get(ev.id) ?? [];
      if (docs.length === 0) return { ...base, status: 'missing' };
      // El mejor documento manda (p. ej. uno vencido y otro vigente → vigente).
      let best: EvidenceEvaluation = { ...base, status: 'missing' };
      for (const d of docs) {
        const s = documentStatus(d, now);
        const status: EvidenceStatus =
          s === 'approved' ? 'valid' : s === 'expiring' ? 'expiring' : 'invalid';
        const candidate = { ...base, status, sourceId: d.id, validUntil: d.expiresAt };
        if (RANK[status] > RANK[best.status]) best = candidate;
      }
      return best;
    }
    case 'matrix': {
      const complete = facts.matrices.get(key);
      if (complete === undefined) return { ...base, status: 'missing' };
      return { ...base, status: complete ? 'valid' : 'invalid' };
    }
    case 'check': {
      const r = facts.checks.get(key);
      if (!r || r === 'skipped') return { ...base, status: 'missing' };
      return { ...base, status: r === 'pass' ? 'valid' : 'invalid' };
    }
    case 'training': {
      const t = facts.trainings.get(key);
      if (!t || t.inScope === 0) return { ...base, status: 'missing' };
      const ratio = t.completed / t.inScope;
      return { ...base, status: ratio >= (t.requiredRatio ?? 1) ? 'valid' : 'invalid' };
    }
    case 'task': {
      const closed = facts.tasks.get(key);
      if (closed === undefined) return { ...base, status: 'missing' };
      return { ...base, status: closed ? 'valid' : 'invalid' };
    }
    case 'manual': {
      const m = facts.manual.get(ev.id);
      if (!m) return { ...base, status: 'missing' };
      if (m.validUntil && m.validUntil.getTime() <= now.getTime()) {
        return { ...base, status: 'invalid', validUntil: m.validUntil };
      }
      return { ...base, status: 'valid', validUntil: m.validUntil };
    }
  }
}

export function isEvidenceMet(s: EvidenceStatus): boolean {
  return s === 'valid' || s === 'expiring';
}

export interface ControlEvaluation {
  requirementId: string;
  status: ControlStatusValue;
  met: number;
  total: number;
  missing: string[];
  evidences: EvidenceEvaluation[];
}

/**
 * Un control cumple si todas sus evidencias están vigentes, es parcial si alguna,
 * no cumple si ninguna (o si no tiene evidencias definidas). "No aplicable" según la
 * Declaración de Aplicabilidad.
 */
export function evaluateControl(
  requirementId: string,
  evidences: readonly EvidenceRequirementInput[],
  facts: ComplianceFacts,
  opts: { applicable?: boolean; now?: Date } = {},
): ControlEvaluation {
  const evals = evidences.map((e) => evaluateEvidence(e, facts, opts.now));
  const met = evals.filter((e) => isEvidenceMet(e.status)).length;
  const total = evals.length;
  const missing = evals.filter((e) => !isEvidenceMet(e.status)).map((e) => e.code);
  let status: ControlStatusValue;
  if (opts.applicable === false) status = 'not_applicable';
  else if (total > 0 && met === total) status = 'compliant';
  else if (met > 0) status = 'partial';
  else status = 'non_compliant';
  return { requirementId, status, met, total, missing, evidences: evals };
}

export interface ComplianceScore {
  compliant: number;
  partial: number;
  nonCompliant: number;
  notApplicable: number;
  applicable: number;
  /** Cumplidos / aplicables, 0–100, redondeado hacia abajo. */
  percent: number;
}

/** % de norma, cláusula o tema: misma función para todo. */
export function complianceScore(statuses: readonly ControlStatusValue[]): ComplianceScore {
  const count = (s: ControlStatusValue) => statuses.filter((x) => x === s).length;
  const compliant = count('compliant');
  const notApplicable = count('not_applicable');
  const applicable = statuses.length - notApplicable;
  return {
    compliant,
    partial: count('partial'),
    nonCompliant: count('non_compliant'),
    notApplicable,
    applicable,
    percent: applicable === 0 ? 0 : Math.floor((compliant / applicable) * 100),
  };
}

/**
 * Normas mapeadas (PCI, SOC 2…): un requisito cumple si todos sus controles NMX
 * mapeados cumplen; parcial si alguno. Sin mapeo → no cumple.
 */
export function deriveMappedStatus(nmxStatuses: readonly ControlStatusValue[]): ControlStatusValue {
  const relevant = nmxStatuses.filter((s) => s !== 'not_applicable');
  if (nmxStatuses.length > 0 && relevant.length === 0) return 'not_applicable';
  if (relevant.length > 0 && relevant.every((s) => s === 'compliant')) return 'compliant';
  if (relevant.some((s) => s === 'compliant' || s === 'partial')) return 'partial';
  return 'non_compliant';
}
