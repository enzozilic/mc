/**
 * Catálogo NMX-I-27001/27002 extraído de los PDF por scripts/extract-normas.py.
 *
 * - `nmx-index.json` (versionado): solo códigos y títulos.
 * - `nmx-27001.full.json` y `nmx-27002.full.json` (fuera de git, D-04): texto completo.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CATALOG_DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');

export const ATTRIBUTE_DIMENSIONS = [
  'controlType',
  'securityProperty',
  'cyberConcept',
  'operationalCapability',
  'securityDomain',
] as const;
export type AttributeDimension = (typeof ATTRIBUTE_DIMENSIONS)[number];

export interface SourceInfo {
  file: string;
  sha256: string;
  pages?: number;
}

export interface NmxClause {
  code: string;
  title: string;
  kind: 'section' | 'clause';
  parentCode: string | null;
  text?: string;
}

export interface NmxTheme {
  code: string;
  title: string;
}

export interface NmxIndexControl {
  code: string;
  theme: string;
  title: string;
  title27002: string | null;
}

export interface NmxIndex {
  version: string;
  sources: { '27001': SourceInfo; '27002': SourceInfo };
  clauses: NmxClause[];
  themes: NmxTheme[];
  controls: NmxIndexControl[];
}

export interface Nmx27001Full {
  version: string;
  source: SourceInfo;
  clauses: Required<NmxClause>[];
  themes: NmxTheme[];
  controls: { code: string; theme: string; title: string; text: string }[];
}

export interface Nmx27002Control {
  code: string;
  theme: string;
  title: string;
  attributes: Record<AttributeDimension, string[]>;
  control: string;
  purpose: string;
  guidance: string;
  otherInfo: string;
}

export interface Nmx27002Full {
  version: string;
  source: SourceInfo;
  themes: NmxTheme[];
  controls: Nmx27002Control[];
}

export interface TitleDivergence {
  code: string;
  title27001: string;
  title27002: string;
}

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(join(CATALOG_DATA_DIR, file), 'utf8')) as T;
}

export const FULL_FILES = ['nmx-27001.full.json', 'nmx-27002.full.json'] as const;

export function hasFullCatalog(): boolean {
  return FULL_FILES.every((f) => existsSync(join(CATALOG_DATA_DIR, f)));
}

export function loadNmxIndex(): NmxIndex {
  return readJson<NmxIndex>('nmx-index.json');
}

export function loadTitleDivergences(): TitleDivergence[] {
  return readJson<{ divergences: TitleDivergence[] }>('nmx-title-divergences.json').divergences;
}

/** Carga el texto completo. Falla con instrucciones si no se ha ejecutado la extracción. */
export function loadNmxFull(): { n27001: Nmx27001Full; n27002: Nmx27002Full } {
  if (!hasFullCatalog()) {
    throw new Error(
      'Faltan packages/catalog/data/*.full.json (texto completo de la NMX, fuera de git por D-04).\n' +
        'Coloca los PDF en docs/normas/ y ejecuta:\n' +
        '  python3 -m venv .venv-normas\n' +
        '  .venv-normas/bin/pip install -r scripts/requirements-normas.txt\n' +
        '  .venv-normas/bin/python scripts/extract-normas.py',
    );
  }
  return {
    n27001: readJson<Nmx27001Full>('nmx-27001.full.json'),
    n27002: readJson<Nmx27002Full>('nmx-27002.full.json'),
  };
}

/** Forma de comparación de títulos: sin mayúsculas, tildes ni puntuación. */
export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Ordena códigos tipo "5.10" < "5.9" numéricamente. */
export function compareCodes(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? -1) - (pb[i] ?? -1);
    if (d !== 0) return d;
  }
  return 0;
}
