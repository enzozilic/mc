import * as React from 'react';
import { ChevronRight } from 'lucide-react';

export interface Crumb {
  label: string;
  href?: string;
}

/** Migas de pan; la última es la página actual. `LinkComponent` permite usar next/link. */
export function Breadcrumb({
  items,
  label = 'Ruta de navegación',
  LinkComponent = 'a',
}: {
  items: Crumb[];
  label?: string;
  LinkComponent?: React.ElementType;
}) {
  if (items.length === 0) return null;
  return (
    <nav aria-label={label}>
      <ol className="flex flex-wrap items-center gap-1 text-[13px] text-muted">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${c.label}-${i}`} className="flex items-center gap-1">
              {c.href && !last ? (
                <LinkComponent href={c.href} className="rounded-sm transition-colors hover:text-fg">
                  {c.label}
                </LinkComponent>
              ) : (
                <span
                  aria-current={last ? 'page' : undefined}
                  className={last ? 'text-fg' : undefined}
                >
                  {c.label}
                </span>
              )}
              {!last ? <ChevronRight aria-hidden className="size-3.5 text-subtle" /> : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
