/**
 * Reglas puras de los registros (Personal, Activos, Riesgos, Accesos):
 * puntajes de riesgo, completitud de matrices (evidencias de cumplimiento) y
 * comparación de versiones guardadas.
 */

// ── Riesgos ──────────────────────────────────────────────────────────────

export interface RiskMatrixConfig {
  /** Escala de impacto y probabilidad: 1..size. */
  size: number;
  /** Puntaje máximo (incluido) de cada nivel; sobre `high` es crítico. */
  thresholds: { low: number; medium: number; high: number };
}

export const DEFAULT_RISK_MATRIX_CONFIG: RiskMatrixConfig = {
  size: 5,
  thresholds: { low: 4, medium: 9, high: 16 },
};

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

export function parseRiskMatrixConfig(raw: unknown): RiskMatrixConfig {
  const r = (raw ?? {}) as Partial<RiskMatrixConfig>;
  const size = Number.isInteger(r.size) && r.size! >= 3 && r.size! <= 10 ? r.size! : 5;
  const t = r.thresholds ?? DEFAULT_RISK_MATRIX_CONFIG.thresholds;
  const ok = t.low < t.medium && t.medium < t.high && t.high < size * size;
  return { size, thresholds: ok ? t : DEFAULT_RISK_MATRIX_CONFIG.thresholds };
}

/** impacto × probabilidad, o null si falta alguno. Valida el rango 1..size. */
export function riskScore(
  impact: number | null | undefined,
  probability: number | null | undefined,
  cfg: RiskMatrixConfig = DEFAULT_RISK_MATRIX_CONFIG,
): number | null {
  if (impact == null || probability == null) return null;
  for (const v of [impact, probability]) {
    if (!Number.isInteger(v) || v < 1 || v > cfg.size) {
      throw new RangeError(`Valor fuera de la escala 1–${cfg.size}`);
    }
  }
  return impact * probability;
}

export function riskLevel(
  score: number | null,
  cfg: RiskMatrixConfig = DEFAULT_RISK_MATRIX_CONFIG,
): RiskLevel | null {
  if (score == null) return null;
  if (score <= cfg.thresholds.low) return 'low';
  if (score <= cfg.thresholds.medium) return 'medium';
  if (score <= cfg.thresholds.high) return 'high';
  return 'critical';
}

export interface RiskForCompleteness {
  ownerPersonId: string | null;
  inherentImpact: number | null;
  inherentProbability: number | null;
  treatment: 'mitigate' | 'accept' | 'transfer' | 'avoid' | null;
  residualImpact: number | null;
  residualProbability: number | null;
  controlCount: number;
}

/** Qué le falta a un riesgo para estar completo (vacío = completo). */
export function riskGaps(r: RiskForCompleteness): string[] {
  const gaps: string[] = [];
  if (!r.ownerPersonId) gaps.push('owner');
  if (r.inherentImpact == null || r.inherentProbability == null) gaps.push('inherent');
  if (!r.treatment) gaps.push('treatment');
  if (r.treatment === 'mitigate' && r.controlCount === 0) gaps.push('controls');
  if (r.residualImpact == null || r.residualProbability == null) gaps.push('residual');
  return gaps;
}

// ── Activos ──────────────────────────────────────────────────────────────

export interface AssetForCompleteness {
  classification: string | null;
  criticality: string | null;
  ownerPersonId: string | null;
}

export function assetGaps(a: AssetForCompleteness): string[] {
  const gaps: string[] = [];
  if (!a.classification) gaps.push('classification');
  if (!a.criticality) gaps.push('criticality');
  if (!a.ownerPersonId) gaps.push('owner');
  return gaps;
}

// ── Accesos ──────────────────────────────────────────────────────────────

export interface GrantForCompleteness {
  id: string;
  personStatus: 'active' | 'inactive';
  revokedAt: Date | null;
  hasGrantEvidence: boolean;
  hasRevocationEvidence: boolean;
}

export type AccessIssue =
  'missing_grant_evidence' | 'incomplete_offboarding' | 'missing_revocation_evidence';

/** Problemas de un acceso: generan tareas y bloquean la evidencia de la matriz. */
export function accessIssues(g: GrantForCompleteness): AccessIssue[] {
  const issues: AccessIssue[] = [];
  if (!g.hasGrantEvidence) issues.push('missing_grant_evidence');
  if (g.personStatus === 'inactive' && !g.revokedAt) issues.push('incomplete_offboarding');
  if (g.revokedAt && !g.hasRevocationEvidence) issues.push('missing_revocation_evidence');
  return issues;
}

/**
 * Completitud de una matriz: `undefined` si está vacía (evidencia faltante),
 * true si todas las filas están completas.
 */
export function matrixComplete<T>(
  rows: readonly T[],
  gaps: (row: T) => readonly unknown[],
): boolean | undefined {
  if (rows.length === 0) return undefined;
  return rows.every((r) => gaps(r).length === 0);
}

// ── Versiones de matrices ────────────────────────────────────────────────

export type SnapshotRow = { code: string } & Record<string, unknown>;

export interface SnapshotDiff {
  added: string[];
  removed: string[];
  changed: { code: string; fields: { field: string; before: unknown; after: unknown }[] }[];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Compara dos versiones de una matriz por código de fila. */
export function diffSnapshots(
  before: readonly SnapshotRow[],
  after: readonly SnapshotRow[],
): SnapshotDiff {
  const b = new Map(before.map((r) => [r.code, r]));
  const a = new Map(after.map((r) => [r.code, r]));
  const diff: SnapshotDiff = { added: [], removed: [], changed: [] };
  for (const code of a.keys()) if (!b.has(code)) diff.added.push(code);
  for (const code of b.keys()) if (!a.has(code)) diff.removed.push(code);
  for (const [code, row] of a) {
    const old = b.get(code);
    if (!old) continue;
    const fields = [...new Set([...Object.keys(old), ...Object.keys(row)])]
      .filter((f) => f !== 'code' && !same(old[f], row[f]))
      .map((field) => ({ field, before: old[field], after: row[field] }));
    if (fields.length > 0) diff.changed.push({ code, fields });
  }
  return diff;
}

const BOM = String.fromCharCode(0xfeff);

// ── CSV ──────────────────────────────────────────────────────────────────

/** Parser CSV (RFC 4180): comillas, comillas escapadas, saltos de línea y `,` o `;`. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const sep =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === sep) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

/**
 * Serializa a CSV. Neutraliza la inyección de fórmulas (=, +, -, @, tab, CR) al
 * abrir el archivo en Excel anteponiendo un apóstrofo.
 */
export function toCsv(rows: readonly (readonly unknown[])[]): string {
  const cell = (v: unknown) => {
    let s = v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return BOM + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export interface PersonImportRow {
  line: number;
  firstName: string;
  lastName: string;
  email: string;
  department: string | null;
  position: string | null;
  hireDate: Date | null;
}

export interface ImportPreview<T> {
  valid: T[];
  errors: { line: number; message: string }[];
}

const HEADER_ALIASES: Record<string, keyof Omit<PersonImportRow, 'line'>> = {
  nombre: 'firstName',
  nombres: 'firstName',
  'first name': 'firstName',
  firstname: 'firstName',
  apellido: 'lastName',
  apellidos: 'lastName',
  'last name': 'lastName',
  lastname: 'lastName',
  correo: 'email',
  email: 'email',
  'correo electrónico': 'email',
  'correo electronico': 'email',
  área: 'department',
  area: 'department',
  departamento: 'department',
  department: 'department',
  cargo: 'position',
  position: 'position',
  'fecha de ingreso': 'hireDate',
  ingreso: 'hireDate',
  'hire date': 'hireDate',
};

/** Fecha dd-mm-aaaa, dd/mm/aaaa o aaaa-mm-dd → Date UTC (sin hora). */
export function parseDateOnly(s: string): Date | null {
  const t = s.trim();
  let y: number, m: number, d: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(t)))
    [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date : null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Valida un CSV de personal antes de importarlo (vista previa con errores por línea). */
export function previewPeopleImport(text: string, maxRows = 2000): ImportPreview<PersonImportRow> {
  const rows = parseCsv(text);
  const out: ImportPreview<PersonImportRow> = { valid: [], errors: [] };
  if (rows.length === 0) {
    out.errors.push({ line: 1, message: 'Archivo vacío' });
    return out;
  }
  const header = rows[0]!.map((h) => HEADER_ALIASES[h.trim().toLowerCase()]);
  for (const req of ['firstName', 'lastName', 'email'] as const) {
    if (!header.includes(req)) out.errors.push({ line: 1, message: `Falta la columna ${req}` });
  }
  if (out.errors.length > 0) return out;
  if (rows.length - 1 > maxRows) {
    out.errors.push({ line: 1, message: `Máximo ${maxRows} filas por importación` });
    return out;
  }
  const seen = new Set<string>();
  rows.slice(1).forEach((cells, i) => {
    const line = i + 2;
    const get = (k: keyof Omit<PersonImportRow, 'line'>) => {
      const idx = header.indexOf(k);
      return idx >= 0 ? (cells[idx] ?? '').trim() : '';
    };
    const email = get('email').toLowerCase();
    const hire = get('hireDate');
    const hireDate = hire ? parseDateOnly(hire) : null;
    if (!get('firstName') || !get('lastName'))
      return out.errors.push({ line, message: 'Nombre y apellido son obligatorios' });
    if (!EMAIL.test(email))
      return out.errors.push({ line, message: `Correo inválido: ${email || '(vacío)'}` });
    if (seen.has(email))
      return out.errors.push({ line, message: `Correo repetido en el archivo: ${email}` });
    if (hire && !hireDate) return out.errors.push({ line, message: `Fecha inválida: ${hire}` });
    seen.add(email);
    out.valid.push({
      line,
      firstName: get('firstName').slice(0, 100),
      lastName: get('lastName').slice(0, 100),
      email,
      department: get('department') || null,
      position: get('position') || null,
      hireDate,
    });
  });
  return out;
}
