import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { CircleHelp, Construction, Lock } from 'lucide-react';
import { can } from '@atalaya/core/rbac';
import { Badge, Breadcrumb, buttonVariants, EmptyState } from '@atalaya/ui';
import { getPageContext } from '@/lib/context';
import { findNavItem, groupForPath } from '@/lib/nav';
import { NavIcon } from './shell/icons';

interface Props {
  moduleKey: string;
  children?: React.ReactNode;
  /** Acción primaria (y secundarias) de la vista, alineadas a la derecha del título. */
  actions?: React.ReactNode;
  /** Migas adicionales para vistas de detalle (p. ej. el nombre del registro). */
  trail?: { label: string; href?: string }[];
}

/**
 * Cabecera común de módulo (título, descripción, "¿Cómo utilizar el módulo?")
 * y control de acceso por rol. Sin children muestra el estado "en construcción".
 */
export async function ModulePage({ moduleKey, children, actions, trail = [] }: Props) {
  const ctx = await getPageContext();
  const item = findNavItem(moduleKey);
  const [tn, tg, tm, tc, tf, tr] = await Promise.all([
    getTranslations('nav.items'),
    getTranslations('nav.groups'),
    getTranslations('modules'),
    getTranslations('common'),
    getTranslations('forbidden'),
    getTranslations('roles'),
  ]);

  if (!can(ctx.membership.role, item.permission)) {
    return (
      <EmptyState
        icon={<Lock />}
        title={tf('title')}
        description={tf('body', { role: tr(ctx.membership.role) })}
        action={
          <Link href="/" className={buttonVariants({ variant: 'outline' })}>
            {tc('backHome')}
          </Link>
        }
      />
    );
  }

  const group = groupForPath(item.href);
  const crumbs = [
    ...(group ? [{ label: tg(group) }] : []),
    { label: tn(moduleKey), href: trail.length ? item.href : undefined },
    ...trail,
  ];

  return (
    <div className="mx-auto max-w-7xl animate-page-in space-y-6">
      <header className="space-y-3">
        <Breadcrumb items={crumbs} label={tc('breadcrumb')} LinkComponent={Link} />
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 hidden size-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary sm:grid">
              <NavIcon name={item.icon} className="size-5" />
            </span>
            <div className="min-w-0 space-y-1">
              <h1 className="text-2xl font-semibold tracking-tight">{tn(moduleKey)}</h1>
              <p className="max-w-2xl text-sm text-muted">{tm(moduleKey)}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/help/${item.helpSlug}`}
              className={buttonVariants({ variant: 'ghost', size: 'sm' })}
            >
              <CircleHelp aria-hidden />
              {tc('howToUse')}
            </Link>
            {actions}
          </div>
        </div>
      </header>
      {children ?? (
        <EmptyState
          icon={<Construction />}
          title={tm('placeholderTitle')}
          description={tm('placeholderBody', { phase: item.phase })}
          action={
            <div className="flex items-center gap-2">
              <Badge tone="primary">{tc('phase', { phase: item.phase })}</Badge>
              <Link
                href={`/help/${item.helpSlug}`}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                {tc('howToUse')}
              </Link>
            </div>
          }
        />
      )}
    </div>
  );
}
