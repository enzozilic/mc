import { describe, expect, it } from 'vitest';
import {
  ATTRIBUTE_DIMENSIONS,
  compareCodes,
  hasFullCatalog,
  loadNmxFull,
  loadNmxIndex,
  loadTitleDivergences,
  normalizeTitle,
} from '../src/nmx';

/** Controles por tema en ISO/IEC 27001:2022 Anexo A (5: 37, 6: 8, 7: 14, 8: 34). */
const EXPECTED_PER_THEME: Record<string, number> = { '5': 37, '6': 8, '7': 14, '8': 34 };

function expectContinuousNumbering(codes: string[]) {
  for (const [theme, count] of Object.entries(EXPECTED_PER_THEME)) {
    const expected = Array.from({ length: count }, (_, i) => `${theme}.${i + 1}`);
    expect(codes.filter((c) => c.startsWith(`${theme}.`))).toEqual(expected);
  }
}

function expectTitlesMatch(pairs: { code: string; a: string; b: string }[]) {
  const divergences = new Map(loadTitleDivergences().map((d) => [d.code, d]));
  const unexpected: string[] = [];
  for (const { code, a, b } of pairs) {
    if (normalizeTitle(a) === normalizeTitle(b)) {
      expect(divergences.has(code), `${code} figura como divergente pero ya coincide`).toBe(false);
      continue;
    }
    const known = divergences.get(code);
    if (!known || known.title27001 !== a || known.title27002 !== b) {
      unexpected.push(`${code}: 27001 «${a}» ≠ 27002 «${b}»`);
    }
  }
  expect(unexpected, 'títulos distintos no registrados en nmx-title-divergences.json').toEqual([]);
}

describe('índice NMX versionado (nmx-index.json)', () => {
  const index = loadNmxIndex();

  it('tiene 93 controles', () => {
    expect(index.controls).toHaveLength(93);
  });

  it('numera los controles de forma continua por tema', () => {
    expectContinuousNumbering(index.controls.map((c) => c.code));
    expect(index.controls.every((c) => c.code.startsWith(`${c.theme}.`))).toBe(true);
  });

  it('tiene los 4 temas del Anexo A', () => {
    expect(index.themes.map((t) => t.code)).toEqual(['5', '6', '7', '8']);
  });

  it('tiene las cláusulas 4 a 10 con jerarquía coherente', () => {
    const codes = index.clauses.map((c) => c.code);
    expect(codes.filter((c) => !c.includes('.'))).toEqual(['4', '5', '6', '7', '8', '9', '10']);
    expect([...codes].sort(compareCodes)).toEqual(codes);
    for (const c of index.clauses) {
      if (c.parentCode) expect(codes).toContain(c.parentCode);
      expect(c.title.length).toBeGreaterThan(3);
    }
    for (const required of ['4.3', '5.2', '6.1.2', '6.1.3', '7.5.3', '9.2', '9.3', '10.2']) {
      expect(codes).toContain(required);
    }
  });

  it('los títulos coinciden entre 27001 y 27002 (salvo divergencias revisadas)', () => {
    expectTitlesMatch(
      index.controls.map((c) => ({ code: c.code, a: c.title, b: c.title27002 ?? '' })),
    );
  });

  it('no contiene texto normativo (D-04)', () => {
    const raw = JSON.stringify(index);
    expect(raw).not.toMatch(/"(text|purpose|guidance|otherInfo)"/);
  });

  it('registra el SHA-256 de cada PDF de origen', () => {
    expect(index.sources['27001'].sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(index.sources['27002'].sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe.skipIf(!hasFullCatalog())('extracción completa (*.full.json, local)', () => {
  const { n27001, n27002 } = hasFullCatalog()
    ? loadNmxFull()
    : ({} as ReturnType<typeof loadNmxFull>);

  it('27001 y 27002 tienen 93 controles con numeración continua', () => {
    expect(n27001.controls).toHaveLength(93);
    expect(n27002.controls).toHaveLength(93);
    expectContinuousNumbering(n27001.controls.map((c) => c.code));
    expectContinuousNumbering(n27002.controls.map((c) => c.code));
  });

  it('los títulos coinciden entre 27001 y 27002 (salvo divergencias revisadas)', () => {
    const t2 = new Map(n27002.controls.map((c) => [c.code, c.title]));
    expectTitlesMatch(
      n27001.controls.map((c) => ({ code: c.code, a: c.title, b: t2.get(c.code) ?? '' })),
    );
  });

  it('coincide con el índice versionado y con el mismo PDF', () => {
    const index = loadNmxIndex();
    expect(n27001.source.sha256).toBe(index.sources['27001'].sha256);
    expect(n27002.source.sha256).toBe(index.sources['27002'].sha256);
    expect(n27001.controls.map((c) => [c.code, c.title])).toEqual(
      index.controls.map((c) => [c.code, c.title]),
    );
  });

  it('cada control 27001 tiene texto normativo con "debe"', () => {
    for (const c of n27001.controls) {
      expect(c.text, c.code).toMatch(/deb(e|en)/i);
      expect(c.text, c.code).not.toMatch(/PROHIBIDA LA COPIA|PROY-NMX/);
    }
  });

  it('cada control 27002 tiene control, propósito, guía y los 5 atributos', () => {
    for (const c of n27002.controls) {
      expect(c.control.length, c.code).toBeGreaterThan(20);
      expect(c.purpose.length, c.code).toBeGreaterThan(20);
      expect(c.guidance.length, c.code).toBeGreaterThan(50);
      for (const dim of ATTRIBUTE_DIMENSIONS) {
        expect(c.attributes[dim].length, `${c.code} ${dim}`).toBeGreaterThan(0);
        for (const v of c.attributes[dim]) expect(v, `${c.code} ${dim}`).toMatch(/^#[\p{L}_]+$/u);
      }
      expect(
        c.attributes.controlType.every((v) => /^#(Preventivo|Detectivo|Correctivo)$/.test(v)),
        c.code,
      ).toBe(true);
      for (const field of [c.control, c.purpose, c.guidance, c.otherInfo]) {
        expect(field, c.code).not.toMatch(
          /PROHIBIDA LA COPIA|PROY-NMX-I-27002-NYCE-2022\n|\d+\/232/,
        );
      }
    }
  });

  it('las cláusulas con requisitos tienen texto', () => {
    const leaves = n27001.clauses.filter(
      (c) => !n27001.clauses.some((o) => o.parentCode === c.code),
    );
    for (const c of leaves) expect(c.text.length, c.code).toBeGreaterThan(40);
  });
});

describe('catálogo de riesgos', () => {
  it('solo referencia controles existentes del Anexo A', async () => {
    const { RISK_CATALOG } = await import('../src/risk-catalog');
    const codes = new Set(
      loadNmxIndex().controls.map((c: { code: string }) =>
        c.code.startsWith('A.') ? c.code : `A.${c.code}`,
      ),
    );
    for (const e of RISK_CATALOG)
      for (const c of e.controls) expect(codes, `${e.name}: ${c}`).toContain(c);
  });
});
