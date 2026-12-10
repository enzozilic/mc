'use client';

import { DropdownMenu } from 'radix-ui';
import { useEffect, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Building2, Check, LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { signOutAction, switchOrganizationAction } from './actions';

interface Props {
  user: { name: string | null; email: string };
  role: string;
  currentOrgId: string;
  organizations: { organizationId: string; name: string; role: string }[];
  isPlatformAdmin?: boolean;
  adminLabel?: string;
}

export function UserMenu({
  user,
  role,
  currentOrgId,
  organizations,
  isPlatformAdmin,
  adminLabel,
}: Props) {
  const t = useTranslations('topbar');
  const tc = useTranslations('common');
  const [theme, setTheme] = useState<'light' | 'dark' | 'system'>('system');
  useEffect(() => {
    const v = document.documentElement.dataset.theme;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lee el tema ya aplicado por el servidor
    if (v === 'light' || v === 'dark') setTheme(v);
  }, []);
  const applyTheme = (v: 'light' | 'dark' | 'system') => {
    setTheme(v);
    if (v === 'system') {
      delete document.documentElement.dataset.theme;
      document.cookie = 'theme=; path=/; max-age=0; samesite=lax';
    } else {
      document.documentElement.dataset.theme = v;
      document.cookie = `theme=${v}; path=/; max-age=31536000; samesite=lax`;
    }
  };
  const tr = useTranslations('roles');
  const [pending, startTransition] = useTransition();
  const current = organizations.find((o) => o.organizationId === currentOrgId);
  const initials = (user.name ?? user.email)
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <DropdownMenu.Root>
      {/* Sin aria-label: el nombre accesible debe incluir el texto visible (WCAG 2.5.3). */}
      <DropdownMenu.Trigger className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-surface-2">
        <span className="sr-only">{t('userMenu')}</span>
        <span
          aria-hidden
          className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-fg"
        >
          {initials}
        </span>
        <span className="hidden text-left text-xs leading-tight md:block">
          <span className="block font-medium">{current?.name}</span>
          <span className="block text-muted">{tr(role)}</span>
        </span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 w-72 rounded-md border border-border bg-surface p-1 shadow-lg"
        >
          <div className="px-3 py-2">
            <div className="text-sm font-medium">{user.name ?? user.email}</div>
            <div className="text-xs text-muted">{user.email}</div>
            <div className="mt-1 text-xs text-muted">
              {current?.name} · {tr(role)}
            </div>
          </div>
          {organizations.length > 1 && (
            <>
              <DropdownMenu.Separator className="my-1 h-px bg-border" />
              <DropdownMenu.Label className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
                {t('switchOrg')}
              </DropdownMenu.Label>
              {organizations.map((o) => (
                <DropdownMenu.Item
                  key={o.organizationId}
                  disabled={pending}
                  onSelect={() => startTransition(() => switchOrganizationAction(o.organizationId))}
                  className="flex cursor-pointer items-center justify-between rounded px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface-2"
                >
                  <span>{o.name}</span>
                  {o.organizationId === currentOrgId && (
                    <Check aria-hidden className="size-4 text-primary" />
                  )}
                </DropdownMenu.Item>
              ))}
            </>
          )}
          {isPlatformAdmin ? (
            <>
              <DropdownMenu.Separator className="my-1 h-px bg-border" />
              <DropdownMenu.Item asChild>
                <Link
                  href="/admin"
                  className="flex cursor-pointer items-center gap-2 rounded px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface-2"
                >
                  <Building2 aria-hidden className="size-4" /> {adminLabel}
                </Link>
              </DropdownMenu.Item>
            </>
          ) : null}
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Label className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
            {tc('theme')}
          </DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={theme}
            onValueChange={(v) => applyTheme(v as 'light' | 'dark' | 'system')}
            className="grid grid-cols-3 gap-1 px-1 pb-1"
          >
            {(
              [
                ['light', Sun, tc('themeLight')],
                ['dark', Moon, tc('themeDark')],
                ['system', Monitor, tc('themeSystem')],
              ] as const
            ).map(([v, Icon, label]) => (
              <DropdownMenu.RadioItem
                key={v}
                value={v}
                onSelect={(e) => e.preventDefault()}
                className="flex cursor-pointer flex-col items-center gap-1 rounded-md border border-transparent px-2 py-2 text-xs outline-none data-[highlighted]:bg-surface-2 data-[state=checked]:border-primary data-[state=checked]:bg-primary-soft data-[state=checked]:text-primary"
              >
                <Icon aria-hidden className="size-4" />
                {label}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item
            onSelect={() => startTransition(() => signOutAction())}
            className="flex cursor-pointer items-center gap-2 rounded px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface-2"
          >
            <LogOut aria-hidden className="size-4" /> {t('signOut')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
