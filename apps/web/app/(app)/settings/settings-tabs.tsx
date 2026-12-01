'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@atalaya/ui';

export function SettingsTabs({ items }: { items: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Configuración" className="overflow-x-auto border-b border-border">
      <ul className="flex gap-1">
        {items.map((i) => {
          const active = pathname.startsWith(i.href);
          return (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-block border-b-2 border-transparent px-3 py-2 text-sm text-muted hover:text-fg',
                  active && 'border-accent font-medium text-fg',
                )}
              >
                {i.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
