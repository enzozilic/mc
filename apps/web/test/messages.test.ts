import { describe, expect, it } from 'vitest';
import { IntlMessageFormat } from 'intl-messageformat';
import es from '../messages/es.json';
import en from '../messages/en.json';

type Tree = { [k: string]: string | Tree };

function flatten(t: Tree, prefix = ''): Record<string, string> {
  return Object.entries(t).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    return typeof v === 'string' ? { ...acc, [key]: v } : { ...acc, ...flatten(v, key) };
  }, {});
}

describe('mensajes i18n', () => {
  const fes = flatten(es as Tree);
  const fen = flatten(en as Tree);

  it('es y en tienen las mismas claves', () => {
    expect(Object.keys(fes).filter((k) => !(k in fen))).toEqual([]);
    expect(Object.keys(fen).filter((k) => !(k in fes))).toEqual([]);
  });

  it('todos los mensajes son ICU válidos (p. ej. sin llaves sueltas)', () => {
    const bad: string[] = [];
    for (const [locale, msgs] of [
      ['es', fes],
      ['en', fen],
    ] as const) {
      for (const [k, v] of Object.entries(msgs)) {
        try {
          new IntlMessageFormat(v, locale);
        } catch (e) {
          bad.push(`${locale}:${k}: ${(e as Error).message}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
