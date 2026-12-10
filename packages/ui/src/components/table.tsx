'use client';

import * as React from 'react';
import { Search } from 'lucide-react';
import { cn } from '../cn';

/**
 * Tabla con tres comportamientos opcionales, todos sin cambiar los datos:
 * - En móvil (< 768 px) cada fila se muestra como tarjeta; las etiquetas salen de los `<th>`.
 * - `searchLabel`: buscador que filtra las filas por su texto visible.
 * - `sticky`: encabezado fijo con scroll vertical dentro de la tabla (escritorio).
 */
export function Table({
  className,
  searchLabel,
  sticky,
  children,
  ...props
}: React.TableHTMLAttributes<HTMLTableElement> & { searchLabel?: string; sticky?: boolean }) {
  const ref = React.useRef<HTMLTableElement>(null);
  const [query, setQuery] = React.useState('');
  const [shown, setShown] = React.useState<number | null>(null);

  // Copia el texto de cada encabezado a sus celdas para la vista de tarjetas.
  React.useEffect(() => {
    const table = ref.current;
    if (!table) return;
    const label = () => {
      const heads = Array.from(table.querySelectorAll('thead th')).map(
        (th) => th.textContent?.trim() ?? '',
      );
      table.querySelectorAll('tbody tr').forEach((tr) =>
        Array.from(tr.children).forEach((td, i) => {
          if (heads[i] && !td.hasAttribute('data-label')) td.setAttribute('data-label', heads[i]);
        }),
      );
    };
    label();
    const mo = new MutationObserver(label);
    mo.observe(table, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);

  React.useEffect(() => {
    const table = ref.current;
    if (!table || searchLabel === undefined) return;
    const q = query.trim().toLowerCase();
    let n = 0;
    table.querySelectorAll<HTMLTableRowElement>('tbody > tr').forEach((tr) => {
      const hit = !q || (tr.textContent ?? '').toLowerCase().includes(q);
      tr.hidden = !hit;
      if (hit) n++;
    });
    setShown(q ? n : null);
  }, [query, searchLabel]);

  return (
    <div className="space-y-2">
      {searchLabel !== undefined ? (
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative w-full max-w-xs">
            <span className="sr-only">{searchLabel}</span>
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchLabel}
              className="h-9 w-full rounded-md border border-border-strong bg-surface pr-3 pl-9 text-sm outline-none placeholder:text-subtle focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/40"
            />
          </label>
          {shown !== null ? (
            <span role="status" className="text-xs text-muted">
              {shown}
            </span>
          ) : null}
        </div>
      ) : null}
      <div
        className={cn(
          'table-stack w-full overflow-x-auto rounded-lg border border-border bg-surface shadow-xs',
          sticky && 'md:max-h-[70vh] md:overflow-y-auto',
        )}
      >
        <table
          ref={ref}
          className={cn(
            'w-full border-separate border-spacing-0 text-sm [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-surface-2/60 [&_tbody_tr:last-child>td]:border-b-0',
            sticky && 'md:[&_th]:sticky md:[&_th]:top-0 md:[&_th]:z-10',
            className,
          )}
          {...props}
        >
          {children}
        </table>
      </div>
    </div>
  );
}
export function Th({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={cn(
        'border-b border-border bg-surface-2 px-4 py-2.5 text-left text-xs font-semibold text-muted first:rounded-tl-lg last:rounded-tr-lg',
        className,
      )}
      {...props}
    />
  );
}
export function Td({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={cn('border-b border-border px-4 py-3 align-middle', className)} {...props} />
  );
}
