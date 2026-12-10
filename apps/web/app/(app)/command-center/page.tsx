import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { can, getCommandCenter } from '@atalaya/core';
import { ArrowRight, ArrowUpRight, Sparkles } from 'lucide-react';
import { buttonVariants, Card, cn } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { ProgressBar, ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';

export const metadata = { title: 'Centro de mando' };

function Tile({
  title,
  href,
  linkLabel,
  children,
  className,
}: {
  title: string;
  href: string;
  linkLabel: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card
      className={cn('flex flex-col gap-3 transition-colors hover:border-border-strong', className)}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold text-muted">{title}</h2>
        <Link
          href={href}
          aria-label={linkLabel}
          className="-m-1.5 grid size-7 place-items-center rounded-md text-subtle transition-colors hover:bg-surface-2 hover:text-primary"
        >
          <ArrowUpRight aria-hidden className="size-4" />
        </Link>
      </div>
      {children}
    </Card>
  );
}

export default async function CommandCenterPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'commandCenter:read'))
    return <ModulePage moduleKey="commandCenter" />;
  const [cc, t, td, tcat] = await Promise.all([
    getCommandCenter(ctx),
    getTranslations('workspace.cc'),
    getTranslations('sgsi.docStatus'),
    getTranslations('workspace.category'),
  ]);
  const topCategories = Object.entries(cc.tasks.byCategory)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  // Siguiente paso: lo más urgente primero (tareas vencidas → documentos vencidos → implementación).
  const next =
    cc.tasks.overdue > 0
      ? { key: 'overdue', href: '/tasks', count: cc.tasks.overdue }
      : cc.documents.expired > 0
        ? { key: 'expired', href: '/documents', count: cc.documents.expired }
        : cc.implementation.done < cc.implementation.total
          ? {
              key: 'implementation',
              href: '/implementation',
              count: cc.implementation.total - cc.implementation.done,
            }
          : null;
  const open = (label: string) => t('open', { name: label });
  return (
    <ModulePage moduleKey="commandCenter">
      {next ? (
        <section
          aria-labelledby="next-step"
          className="flex flex-col gap-4 rounded-xl border border-primary/25 bg-primary-soft p-5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary text-primary-fg">
              <Sparkles aria-hidden className="size-5" />
            </span>
            <div className="space-y-0.5">
              <h2 id="next-step" className="text-[13px] font-semibold text-primary">
                {t('nextStep')}
              </h2>
              <p className="text-base font-medium">
                {t(`next.${next.key}` as 'next.overdue', { count: next.count })}
              </p>
            </div>
          </div>
          <Link href={next.href} className={buttonVariants({ variant: 'primary' })}>
            {t(`nextCta.${next.key}` as 'nextCta.overdue')}
            <ArrowRight aria-hidden />
          </Link>
        </section>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Tile title={t('compliance')} href="/compliance" linkLabel={open(t('compliance'))}>
          <p className="text-4xl font-semibold tracking-tight tabular-nums">
            {cc.compliance.controls.percent}
            <span className="ml-0.5 text-2xl text-muted">%</span>
          </p>
          <ProgressBar percent={cc.compliance.controls.percent} label={t('controls')} />
          <p className="text-xs text-muted">
            {t('controls')} {cc.compliance.controls.compliant}/{cc.compliance.controls.applicable} ·{' '}
            {t('clauses')} {cc.compliance.clauses.percent} %
          </p>
        </Tile>
        <Tile
          title={t('implementation')}
          href="/implementation"
          linkLabel={open(t('implementation'))}
        >
          <p className="text-4xl font-semibold tracking-tight tabular-nums">
            {cc.implementation.percent}
            <span className="ml-0.5 text-2xl text-muted">%</span>
          </p>
          <ProgressBar percent={cc.implementation.percent} label={t('implementation')} />
          <p className="text-xs text-muted">
            {t('activities', { done: cc.implementation.done, total: cc.implementation.total })}
          </p>
        </Tile>
        <Tile title={t('documents')} href="/documents" linkLabel={open(t('documents'))}>
          <div className="flex flex-wrap gap-2">
            <ToneBadge tone="success">{`${td('approved')}: ${cc.documents.approved}`}</ToneBadge>
            <ToneBadge tone="warning">{`${td('expiring')}: ${cc.documents.expiring}`}</ToneBadge>
            <ToneBadge tone="danger">{`${td('expired')}: ${cc.documents.expired}`}</ToneBadge>
            <ToneBadge tone="neutral">{`${td('draft')}: ${cc.documents.draft}`}</ToneBadge>
          </div>
        </Tile>
        <Tile title={t('tasks')} href="/tasks" linkLabel={open(t('tasks'))}>
          <p className="text-4xl font-semibold tracking-tight tabular-nums">{cc.tasks.pending}</p>
          <p className="text-xs text-muted">
            {t('overdueTasks', { count: cc.tasks.overdue })} ·{' '}
            {t('urgentTasks', { count: cc.tasks.urgent })}
          </p>
          <ul className="flex flex-wrap gap-1.5 text-xs">
            {topCategories.map(([c, n]) => (
              <li key={c}>
                <Link
                  href={`/tasks?category=${c}`}
                  className="inline-flex rounded-full bg-surface-2 px-2 py-0.5 text-muted transition-colors hover:bg-surface-3 hover:text-fg"
                >
                  {tcat(c as 'other')}: {n}
                </Link>
              </li>
            ))}
          </ul>
        </Tile>
        <Tile title={t('matrices')} href="/assets" linkLabel={open(t('matrices'))}>
          <ul className="space-y-1.5 text-sm">
            <li>
              <Link href="/assets" className="hover:text-primary hover:underline">
                {t('assetsIncomplete', cc.matrices.assets)}
              </Link>
            </li>
            <li>
              <Link href="/risks" className="hover:text-primary hover:underline">
                {t('risksIncomplete', {
                  ...cc.matrices.risks,
                  high: cc.matrices.risks.highResidual,
                })}
              </Link>
            </li>
            <li>
              <Link href="/access" className="hover:text-primary hover:underline">
                {t('accessIssues', {
                  issues: cc.matrices.access.withIssues,
                  total: cc.matrices.access.total,
                })}
              </Link>
            </li>
          </ul>
        </Tile>
        <Tile title={t('team')} href="/staff" linkLabel={open(t('team'))}>
          <p className="text-sm">
            {t('teamLine', { members: cc.team.members, staff: cc.team.activeStaff })}
          </p>
        </Tile>
        <Tile
          title={t('attackSurface')}
          href="/monitoring/domains"
          linkLabel={open(t('attackSurface'))}
        >
          <p className="text-sm">{t('surfaceLine', cc.attackSurface)}</p>
        </Tile>
        <Tile
          title={t('frameworks')}
          href="/settings/plan"
          linkLabel={open(t('frameworks'))}
          className="md:col-span-2 xl:col-span-3"
        >
          <ul className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 xl:grid-cols-3">
            {cc.frameworks.map((f) => (
              <li key={f.key} className="flex items-center justify-between gap-2">
                <span>{f.name}</span>
                <ToneBadge tone={f.status === 'locked' ? 'neutral' : 'success'}>
                  {t(f.status as 'locked')}
                </ToneBadge>
              </li>
            ))}
          </ul>
        </Tile>
      </div>
      <p className="text-xs text-muted">{t('note')}</p>
    </ModulePage>
  );
}
