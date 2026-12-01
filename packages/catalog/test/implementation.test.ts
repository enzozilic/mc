import { describe, expect, it } from 'vitest';
import { evidenceCode, loadNmxIndex, NMX_IMPLEMENTATION_PLAN, parseRequirementKey } from '../src';

const index = loadNmxIndex();
const activities = NMX_IMPLEMENTATION_PLAN.flatMap((p) => p.activities);
const covered = activities.flatMap((a) => a.requirements.map(parseRequirementKey));

describe('plan de implementación NMX', () => {
  it('fases numeradas 1..n y claves únicas', () => {
    expect(NMX_IMPLEMENTATION_PLAN.map((p) => p.number)).toEqual(
      NMX_IMPLEMENTATION_PLAN.map((_, i) => i + 1),
    );
    const keys = activities.map((a) => a.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('solo referencia requisitos que existen en el índice', () => {
    const clauses = new Set(index.clauses.map((c) => c.code));
    const controls = new Set(index.controls.map((c) => c.code));
    for (const r of covered) {
      expect((r.kind === 'clause' ? clauses : controls).has(r.code), `${r.kind} ${r.code}`).toBe(
        true,
      );
    }
  });

  it('cubre los 93 controles del Anexo A', () => {
    const done = new Set(covered.filter((r) => r.kind === 'control').map((r) => r.code));
    expect(index.controls.filter((c) => !done.has(c.code)).map((c) => c.code)).toEqual([]);
  });

  it('cubre todas las cláusulas con requisitos (hojas 4–10)', () => {
    const done = new Set(covered.filter((r) => r.kind === 'clause').map((r) => r.code));
    const leaves = index.clauses.filter(
      (c) => c.kind === 'clause' && !index.clauses.some((o) => o.parentCode === c.code),
    );
    expect(leaves.filter((c) => !done.has(c.code)).map((c) => c.code)).toEqual([]);
  });

  it('códigos de evidencia', () => {
    expect(evidenceCode('A.8.24', 1)).toBe('8.24-E1');
    expect(evidenceCode('6.1.2', 2)).toBe('C6.1.2-E2');
  });
});

describe('evidencias sugeridas por control', () => {
  it('hay al menos dos sugerencias para cada uno de los 93 controles', async () => {
    const { SUGGESTED_EVIDENCES } = await import('../src');
    const missing = loadNmxIndex().controls.filter(
      (c) => (SUGGESTED_EVIDENCES[c.code]?.length ?? 0) < 2,
    );
    expect(missing.map((c) => c.code)).toEqual([]);
    expect(Object.keys(SUGGESTED_EVIDENCES)).toHaveLength(93);
  });
});
