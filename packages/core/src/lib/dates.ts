/** Fechas: se guardan en UTC y se muestran en la zona de la organización como dd-mm-aaaa. */

function parts(date: Date, timeZone: string, withTime: boolean) {
  const fmt = new Intl.DateTimeFormat('es-CL', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' as const } : {}),
  });
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return p as Record<string, string>;
}

export function formatDate(value: Date | string | null | undefined, timeZone = 'UTC'): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  const p = parts(d, timeZone, false);
  return `${p.day}-${p.month}-${p.year}`;
}

export function formatDateTime(value: Date | string | null | undefined, timeZone = 'UTC'): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  const p = parts(d, timeZone, true);
  return `${p.day}-${p.month}-${p.year} ${p.hour}:${p.minute}`;
}

/** Fechas sin hora (columnas @db.Date) se interpretan en UTC para no desplazar el día. */
export function formatDateOnly(value: Date | string | null | undefined): string {
  return formatDate(value, 'UTC');
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function daysBetween(a: Date, b: Date): number {
  return Math.floor((b.getTime() - a.getTime()) / 86_400_000);
}
