'use client';

import { DropdownMenu } from 'radix-ui';
import { useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Check, LogOut } from 'lucide-react';
import { signOutAction, switchOrganizationAction } from './actions';

interface Props {
  user: { name: string | null; email: string };
  role: string;
  currentOrgId: string;
  organizations: { organizationId: string; name: string; role: string }[];
}

export function UserMenu({ user, role, currentOrgId, organizations }: Props) {
  const t = useTranslations('topbar');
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
