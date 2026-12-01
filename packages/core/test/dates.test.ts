import { describe, expect, it } from 'vitest';
import { formatDate, formatDateOnly, formatDateTime, isValidTimeZone } from '../src/lib/dates';
import { slugify } from '../src/lib/tokens';

describe('fechas', () => {
  it('formatea dd-mm-aaaa en la zona de la organización', () => {
    const d = new Date('2026-03-01T02:30:00Z');
    expect(formatDate(d, 'UTC')).toBe('01-03-2026');
    expect(formatDate(d, 'America/Santiago')).toBe('28-02-2026');
    expect(formatDateTime(d, 'America/Mexico_City')).toBe('28-02-2026 20:30');
  });
  it('las fechas sin hora no se desplazan de día', () => {
    expect(formatDateOnly(new Date('2026-12-31T00:00:00Z'))).toBe('31-12-2026');
  });
  it('valores vacíos se muestran como guion', () => {
    expect(formatDate(null)).toBe('—');
  });
  it('valida zonas horarias', () => {
    expect(isValidTimeZone('America/Santiago')).toBe(true);
    expect(isValidTimeZone('Marte/Olympus')).toBe(false);
  });
  it('slugify quita acentos', () => {
    expect(slugify('Innovación & Diseño SpA')).toBe('innovacion-diseno-spa');
  });
});
