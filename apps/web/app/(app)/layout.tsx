import { ViewTransition } from 'react';
import Link from 'next/link';
import { cookies, headers } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { CircleHelp, Settings } from 'lucide-react';
import { can } from '@atalaya/core/rbac';
import { unreadNotificationCount } from '@atalaya/core';
import { NotificationsBell } from '@/components/shell/notifications-bell';
import { FloatingActions } from '@/components/shell/floating';
import { GlobalSearch } from '@/components/shell/global-search';
import { MobileNav, Sidebar } from '@/components/shell/sidebar';
import { UserMenu } from '@/components/shell/user-menu';
import { getPageContext, getUserOrganizations } from '@/lib/context';
import { env } from '@/lib/env';
import { navForRole } from '@/lib/nav';
import { SIDEBAR_COOKIE } from '@/lib/session-cookies';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getPageContext();
  const [orgs, jar, h, t, unread, ta] = await Promise.all([
    getUserOrganizations(ctx.user.id),
    cookies(),
    headers(),
    getTranslations('topbar'),
    unreadNotificationCount(ctx),
    getTranslations('admin'),
  ]);
  const nav = navForRole(ctx.membership.role);
  const settingsHref = nav.settings[0]?.href;

  return (
    <div className="flex min-h-screen">
      <a
        href="#main"
        className="sr-only z-50 rounded bg-accent px-3 py-2 text-accent-fg focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
      >
        Saltar al contenido
      </a>
      <Sidebar
        appName={env.appName}
        shortcuts={nav.shortcuts}
        groups={nav.groups}
        initialCollapsed={jar.get(SIDEBAR_COOKIE)?.value === 'collapsed'}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-surface/85 px-3 backdrop-blur-md sm:gap-3 sm:px-4">
          <MobileNav appName={env.appName} shortcuts={nav.shortcuts} groups={nav.groups} />
          {can(ctx.membership.role, 'search:use') ? (
            <GlobalSearch appName={env.appName} />
          ) : (
            <div className="flex-1" />
          )}
          <div className="ml-auto flex items-center gap-1">
            {/* key: al cambiar el conteo del servidor se reinicia el estado local. */}
            <NotificationsBell key={unread} initialUnread={unread} />
            <Link
              href="/help"
              aria-label={t('help')}
              title={t('help')}
              className="grid size-9 place-items-center rounded-md text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg"
            >
              <CircleHelp aria-hidden className="size-5" />
            </Link>
            {settingsHref && (
              <Link
                href={settingsHref}
                aria-label={t('settings')}
                title={t('settings')}
                className="grid size-9 place-items-center rounded-md text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg"
              >
                <Settings aria-hidden className="size-5" />
              </Link>
            )}
            <UserMenu
              user={{ name: ctx.user.name, email: ctx.user.email }}
              role={ctx.membership.role}
              currentOrgId={ctx.organization.id}
              organizations={orgs.map((o) => ({
                organizationId: o.organizationId,
                name: o.name,
                role: o.role,
              }))}
              isPlatformAdmin={ctx.user.isPlatformAdmin}
              adminLabel={ta('menu')}
            />
          </div>
        </header>
        <main
          id="main"
          tabIndex={-1}
          className="flex-1 px-4 pt-5 pb-24 focus:outline-none sm:px-6 sm:pt-6 lg:px-8"
        >
          <ViewTransition name="page">{children}</ViewTransition>
        </main>
      </div>
      <FloatingActions
        support={env.supportWidget}
        supportId={env.supportWidgetId}
        nonce={h.get('x-nonce') ?? undefined}
      />
    </div>
  );
}
