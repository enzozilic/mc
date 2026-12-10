'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Dialog as D } from 'radix-ui';
import { useTranslations } from 'next-intl';
import { ChevronDown, ChevronsLeft, ChevronsRight, Menu, X } from 'lucide-react';
import { cn } from '@atalaya/ui';
import { BrandMark } from '@/components/brand';
import { groupForPath, type NavGroup, type NavItem } from '@/lib/nav';
import { SIDEBAR_COOKIE } from '@/lib/session-cookies';
import { NavIcon } from './icons';

interface Props {
  appName: string;
  shortcuts: NavItem[];
  groups: NavGroup[];
  initialCollapsed: boolean;
  /** `drawer`: versión para móvil dentro del cajón (sin colapsar). */
  variant?: 'rail' | 'drawer';
}

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Sidebar({ appName, shortcuts, groups, initialCollapsed, variant = 'rail' }: Props) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const [collapsedPref, setCollapsed] = useState(initialCollapsed);
  const collapsed = variant === 'rail' && collapsedPref;
  const [openGroup, setOpenGroup] = useState<string | null>(
    () => groupForPath(pathname) ?? groups[0]?.key ?? null,
  );

  const toggleCollapsed = () => {
    const next = !collapsedPref;
    setCollapsed(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? 'collapsed' : 'expanded'}; path=/; max-age=31536000; samesite=lax`;
  };

  const link = (item: NavItem, nested: boolean) => {
    const active = isActive(pathname, item.href);
    const label = t(`items.${item.key}`);
    return (
      <li key={item.key}>
        <Link
          href={item.href}
          aria-current={active ? 'page' : undefined}
          title={collapsed ? label : undefined}
          className={cn(
            'relative flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-muted transition-colors duration-150 hover:bg-sidebar-active/70 hover:text-sidebar-fg',
            active &&
              'bg-sidebar-active font-medium text-sidebar-fg before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-accent',
            nested && !collapsed && 'pl-9',
            collapsed && 'justify-center px-0',
          )}
        >
          <NavIcon name={item.icon} className={cn('size-4 shrink-0', active && 'text-accent')} />
          <span className={cn(collapsed && 'sr-only')}>{label}</span>
        </Link>
      </li>
    );
  };

  return (
    <aside
      className={cn(
        'flex shrink-0 flex-col bg-sidebar text-sidebar-fg',
        variant === 'rail'
          ? cn(
              'sticky top-0 hidden h-screen border-r border-sidebar-border transition-[width] duration-200 lg:flex',
              collapsed ? 'w-16' : 'w-64',
            )
          : 'h-full w-72',
      )}
    >
      <div className={cn('flex h-14 items-center gap-2 px-4', collapsed && 'justify-center px-0')}>
        <BrandMark className="size-7 shrink-0" />
        {!collapsed && <span className="font-semibold tracking-tight">{appName}</span>}
      </div>
      <nav aria-label={t('mainNav')} className="flex-1 overflow-y-auto px-2 pb-4">
        <ul className="space-y-0.5" aria-label={t('shortcuts')}>
          {shortcuts.map((i) => link(i, false))}
        </ul>
        <div className="my-3 h-px bg-sidebar-border" />
        <ul className="space-y-1">
          {groups.map((g) => {
            const open = openGroup === g.key;
            const label = t(`groups.${g.key}`);
            const panelId = `nav-group-${g.key}`;
            const hasActive = g.items.some((i) => isActive(pathname, i.href));
            return (
              <li key={g.key}>
                <button
                  type="button"
                  aria-expanded={collapsed ? undefined : open}
                  aria-controls={collapsed ? undefined : panelId}
                  title={collapsed ? label : undefined}
                  onClick={() => {
                    if (collapsed) {
                      toggleCollapsed();
                      setOpenGroup(g.key);
                    } else {
                      setOpenGroup(open ? null : g.key);
                    }
                  }}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-md px-3 py-2 text-xs font-semibold uppercase tracking-wide text-sidebar-muted hover:text-sidebar-fg',
                    collapsed && 'justify-center px-0',
                    hasActive && 'text-sidebar-fg',
                  )}
                >
                  <NavIcon name={g.icon} className="size-4 shrink-0" />
                  <span className={cn('flex-1 text-left', collapsed && 'sr-only')}>{label}</span>
                  {!collapsed && (
                    <ChevronDown
                      aria-hidden
                      className={cn('size-4 transition-transform', open && 'rotate-180')}
                    />
                  )}
                </button>
                {(open || collapsed) && (
                  <ul id={panelId} className={cn('mt-0.5 space-y-0.5', collapsed && 'hidden')}>
                    {g.items.map((i) => link(i, true))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </nav>
      {variant === 'rail' ? (
        <div className="border-t border-sidebar-border p-2">
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? t('expand') : t('collapse')}
            className={cn(
              'flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-sidebar-muted hover:bg-sidebar-active hover:text-sidebar-fg',
              collapsed && 'justify-center px-0',
            )}
          >
            {collapsed ? (
              <ChevronsRight aria-hidden className="size-4" />
            ) : (
              <ChevronsLeft aria-hidden className="size-4" />
            )}
            {!collapsed && <span>{t('collapse')}</span>}
          </button>
        </div>
      ) : null}
    </aside>
  );
}

/** Navegación en móvil y tablet: botón ☰ en la barra superior que abre un cajón lateral. */
export function MobileNav(props: Omit<Props, 'variant' | 'initialCollapsed'>) {
  const t = useTranslations('common');
  const [open, setOpen] = useState(false);
  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <D.Trigger
        aria-label={t('openMenu')}
        className="grid size-9 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-fg lg:hidden"
      >
        <Menu aria-hidden className="size-5" />
      </D.Trigger>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 animate-fade-in bg-overlay lg:hidden" />
        <D.Content className="fixed inset-y-0 left-0 z-50 animate-slide-in-left shadow-lg focus:outline-none lg:hidden">
          <D.Title className="sr-only">{props.appName}</D.Title>
          <D.Description className="sr-only">{t('openMenu')}</D.Description>
          {/* Al elegir un destino, el cajón se cierra. */}
          <div
            className="h-full"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('a')) setOpen(false);
            }}
          >
            <Sidebar {...props} initialCollapsed={false} variant="drawer" />
          </div>
          <D.Close
            aria-label={t('close')}
            className="absolute top-3 right-3 grid size-8 place-items-center rounded-md text-sidebar-muted hover:bg-sidebar-active hover:text-sidebar-fg"
          >
            <X aria-hidden className="size-4" />
          </D.Close>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
