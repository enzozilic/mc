import { describe, expect, it } from 'vitest';
import { ROLES } from '@atalaya/core/rbac';
import { ALL_ITEMS, groupForPath, homeForRole, NAV_GROUPS, navForRole, SHORTCUTS } from '@/lib/nav';
import es from '@/messages/es.json';
import en from '@/messages/en.json';

describe('navegación', () => {
  it('estructura: 2 accesos directos y 6 grupos', () => {
    expect(SHORTCUTS.map((s) => s.href)).toEqual(['/onboarding', '/command-center']);
    expect(NAV_GROUPS.map((g) => g.key)).toEqual([
      'management',
      'evidence',
      'monitoring',
      'ethicalHacking',
      'training',
      'soc',
    ]);
  });

  it('el rol sales solo ve el Reporte', () => {
    const nav = navForRole('sales');
    expect(nav.shortcuts).toEqual([]);
    expect(nav.groups.flatMap((g) => g.items.map((i) => i.key))).toEqual(['trustReport']);
    expect(homeForRole('sales')).toBe('/trust-report');
  });

  it('el auditor externo solo ve Auditoría', () => {
    const nav = navForRole('auditor');
    expect(nav.groups.flatMap((g) => g.items.map((i) => i.key))).toEqual(['audit']);
    expect(nav.settings).toEqual([]);
    expect(homeForRole('auditor')).toBe('/audit');
  });

  it('owner ve todo; el aterrizaje es Primeros pasos', () => {
    const nav = navForRole('owner');
    expect(nav.groups.flatMap((g) => g.items)).toHaveLength(
      NAV_GROUPS.flatMap((g) => g.items).length,
    );
    expect(homeForRole('owner')).toBe('/onboarding');
  });

  it('todo rol tiene al menos un destino', () => {
    for (const r of ROLES) expect(homeForRole(r)).toMatch(/^\//);
  });

  it('abre el grupo de la ruta actual', () => {
    expect(groupForPath('/risks/123')).toBe('evidence');
    expect(groupForPath('/monitoring/domains')).toBe('monitoring');
    expect(groupForPath('/command-center')).toBeNull();
  });

  it('cada módulo tiene etiqueta y descripción en es y en', () => {
    for (const i of ALL_ITEMS) {
      for (const m of [es, en]) {
        expect(m.nav.items, i.key).toHaveProperty(i.key);
        expect(m.modules, i.key).toHaveProperty(i.key);
      }
    }
  });

  it('es y en tienen exactamente las mismas claves', () => {
    const keys = (o: object, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) =>
        v && typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`],
      );
    expect(keys(en).sort()).toEqual(keys(es).sort());
  });
});
