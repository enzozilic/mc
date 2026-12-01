/** Reglas puras de la Fase 7: capacitaciones, incidentes y pentesting. */

// ── Capacitaciones ───────────────────────────────────────────────────────

export interface QuizQuestionDef {
  id: string;
  correctIndex: number;
  options: readonly string[];
}

/**
 * Corrige el cuestionario en el servidor. `answers` es pregunta → índice elegido.
 * Una respuesta fuera de rango o ausente cuenta como incorrecta.
 */
export function gradeQuiz(
  questions: readonly QuizQuestionDef[],
  answers: Readonly<Record<string, number>>,
  passingScore: number,
): { correct: number; total: number; score: number; passed: boolean } {
  const total = questions.length;
  const correct = questions.filter((q) => {
    const a = answers[q.id];
    return Number.isInteger(a) && a! >= 0 && a! < q.options.length && a === q.correctIndex;
  }).length;
  const score = total === 0 ? 0 : Math.round((correct / total) * 100);
  return { correct, total, score, passed: total > 0 && score >= passingScore };
}

/** Una capacitación aprobada vale por 12 meses como evidencia. */
export const TRAINING_VALID_MONTHS = 12;
/** Proporción del personal activo que debe tener la capacitación vigente. */
export const TRAINING_REQUIRED_RATIO = 0.9;

// ── Incidentes ───────────────────────────────────────────────────────────

export const INCIDENT_FLOW = [
  'detected',
  'analyzing',
  'contained',
  'eradicated',
  'closed',
] as const;
export type IncidentStatus = (typeof INCIDENT_FLOW)[number];

export type IncidentTransitionError = 'invalid_transition' | 'lessons_required';

/** Solo se avanza (se pueden saltar etapas); cerrar exige lecciones aprendidas. */
export function planIncidentTransition(
  from: IncidentStatus,
  to: IncidentStatus,
  lessonsLearned: string | null | undefined,
): { ok: true } | { ok: false; reason: IncidentTransitionError } {
  if (INCIDENT_FLOW.indexOf(to) <= INCIDENT_FLOW.indexOf(from))
    return { ok: false, reason: 'invalid_transition' };
  if (to === 'closed' && (lessonsLearned?.trim().length ?? 0) < 10)
    return { ok: false, reason: 'lessons_required' };
  return { ok: true };
}

// ── Pentesting ───────────────────────────────────────────────────────────

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';

/** Rangos de severidad de CVSS v3.x / v4.0. */
export function cvssSeverity(score: number): Severity {
  if (!Number.isFinite(score) || score < 0 || score > 10)
    throw new RangeError('CVSS fuera de 0–10');
  if (score === 0) return 'info';
  if (score < 4) return 'low';
  if (score < 7) return 'medium';
  if (score < 9) return 'high';
  return 'critical';
}

const CVSS_VECTOR = /^CVSS:(3\.[01]|4\.0)\/[A-Z]{1,3}:[A-Z]{1,2}(\/[A-Z]{1,3}:[A-Z]{1,2})*$/;

export function isCvssVector(v: string): boolean {
  return CVSS_VECTOR.test(v.trim());
}

export const REMEDIATION_OPEN = ['open', 'in_remediation', 'retest_failed'] as const;

export function isFindingOpen(status: string): boolean {
  return (REMEDIATION_OPEN as readonly string[]).includes(status);
}

/**
 * Cuestionario en texto plano (para el editor): bloques separados por una línea en
 * blanco; la primera línea es la pregunta, `*` marca la opción correcta y `-` las demás.
 *
 *   ¿Qué haces ante un correo sospechoso?
 *   * Lo reporto a seguridad
 *   - Hago clic para ver qué es
 */
export function parseQuizText(text: string): {
  questions: { question: string; options: string[]; correctIndex: number }[];
  errors: string[];
} {
  const questions: { question: string; options: string[]; correctIndex: number }[] = [];
  const errors: string[] = [];
  const blocks = text
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((b) =>
      b
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean),
    )
    .filter((b) => b.length > 0);
  blocks.forEach((lines, i) => {
    const [question, ...rest] = lines;
    const options: string[] = [];
    let correctIndex = -1;
    for (const l of rest) {
      const m = /^([*-])\s*(.+)$/.exec(l);
      if (!m) {
        errors.push(
          `Pregunta ${i + 1}: cada opción debe empezar con * (correcta) o - (incorrecta)`,
        );
        return;
      }
      if (m[1] === '*') {
        if (correctIndex !== -1) {
          errors.push(`Pregunta ${i + 1}: marca solo una opción correcta`);
          return;
        }
        correctIndex = options.length;
      }
      options.push(m[2]!);
    }
    if (options.length < 2) errors.push(`Pregunta ${i + 1}: necesita al menos 2 opciones`);
    else if (correctIndex === -1) errors.push(`Pregunta ${i + 1}: marca la opción correcta con *`);
    else questions.push({ question: question!, options, correctIndex });
  });
  if (blocks.length === 0) errors.push('Agrega al menos una pregunta');
  return { questions, errors };
}
