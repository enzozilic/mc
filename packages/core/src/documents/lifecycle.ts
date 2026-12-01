/** Vigencia de documentos (funciones puras). */

export const EXPIRING_WINDOW_DAYS = 30;
export const DEFAULT_REVIEW_PERIOD_MONTHS = 12;

export type DocumentStatus = 'draft' | 'approved' | 'expiring' | 'expired';

/** Suma meses en UTC, ajustando al último día si el mes destino es más corto (31-ene + 1 = 28/29-feb). */
export function addMonthsUtc(date: Date, months: number): Date {
  const d = new Date(date.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

export function computeExpiry(from: Date, reviewPeriodMonths = DEFAULT_REVIEW_PERIOD_MONTHS): Date {
  if (!Number.isInteger(reviewPeriodMonths) || reviewPeriodMonths < 1) {
    throw new RangeError('reviewPeriodMonths debe ser un entero ≥ 1');
  }
  return addMonthsUtc(from, reviewPeriodMonths);
}

/** Estado según aprobación y vencimiento. Sin aprobación, siempre borrador. */
export function documentStatus(
  doc: { approvedAt: Date | null; expiresAt: Date | null },
  now = new Date(),
): DocumentStatus {
  if (!doc.approvedAt) return 'draft';
  if (!doc.expiresAt) return 'approved';
  if (doc.expiresAt.getTime() <= now.getTime()) return 'expired';
  const windowMs = EXPIRING_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  if (doc.expiresAt.getTime() - now.getTime() <= windowMs) return 'expiring';
  return 'approved';
}

/** Un documento sirve como evidencia si está aprobado y no vencido. */
export function isDocumentValid(
  doc: { approvedAt: Date | null; expiresAt: Date | null },
  now = new Date(),
): boolean {
  const s = documentStatus(doc, now);
  return s === 'approved' || s === 'expiring';
}

/** Siguiente etiqueta de versión: "1.0" → "1.1"; mayor=true: "1.3" → "2.0". */
export function nextVersionLabel(current: string | null | undefined, major = false): string {
  if (!current) return '1.0';
  const m = /^(\d+)\.(\d+)$/.exec(current.trim());
  if (!m) return '1.0';
  const maj = Number(m[1]);
  const min = Number(m[2]);
  return major ? `${maj + 1}.0` : `${maj}.${min + 1}`;
}
