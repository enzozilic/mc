import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { can, getCommandCenter } from '@atalaya/core';
import { Card } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { ProgressBar, ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';

export const metadata = { title: 'Centro de mando' };

function Tile({
  title,
  href,
  children,
}: {
  title: string;
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium text-muted">{title}</h2>
        <Link href={href} className="text-xs text-primary hover:underline">
          {title} →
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
  return (
    <ModulePage moduleKey="commandCenter">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Tile title={t('compliance')} href="/compliance">
          <p className="text-3xl font-semibold">{cc.compliance.controls.percent} %</p>
          <ProgressBar percent={cc.compliance.controls.percent} label={t('controls')} />
          <p className="text-xs text-muted">
            {t('controls')} {cc.compliance.controls.compliant}/{cc.compliance.controls.applicable} ·{' '}
            {t('clauses')} {cc.compliance.clauses.percent} %
          </p>
        </Tile>
        <Tile title={t('implementation')} href="/implementation">
          <p className="text-3xl font-semibold">{cc.implementation.percent} %</p>
          <ProgressBar percent={cc.implementation.percent} label={t('implementation')} />
          <p className="text-xs text-muted">
            {t('activities', { done: cc.implementation.done, total: cc.implementation.total })}
          </p>
        </Tile>
        <Tile title={t('documents')} href="/documents">
          <div className="flex flex-wrap gap-2">
            <ToneBadge tone="success">{`${td('approved')}: ${cc.documents.approved}`}</ToneBadge>
            <ToneBadge tone="warning">{`${td('expiring')}: ${cc.documents.expiring}`}</ToneBadge>
            <ToneBadge tone="danger">{`${td('expired')}: ${cc.documents.expired}`}</ToneBadge>
            <ToneBadge tone="neutral">{`${td('draft')}: ${cc.documents.draft}`}</ToneBadge>
          </div>
        </Tile>
        <Tile title={t('tasks')} href="/tasks">
          <p className="text-3xl font-semibold">{cc.tasks.pending}</p>
          <p className="text-xs text-muted">
            {t('overdueTasks', { count: cc.tasks.overdue })} ·{' '}
            {t('urgentTasks', { count: cc.tasks.urgent })}
          </p>
          <ul className="text-xs">
            {topCategories.map(([c, n]) => (
              <li key={c}>
                <Link href={`/tasks?category=${c}`} className="hover:underline">
                  {tcat(c as 'other')}: {n}
                </Link>
              </li>
            ))}
          </ul>
        </Tile>
        <Tile title={t('matrices')} href="/assets">
          <ul className="space-y-1 text-sm">
            <li>
              <Link href="/assets" className="hover:underline">
                {t('assetsIncomplete', cc.matrices.assets)}
              </Link>
            </li>
            <li>
              <Link href="/risks" className="hover:underline">
                {t('risksIncomplete', {
                  ...cc.matrices.risks,
                  high: cc.matrices.risks.highResidual,
                })}
              </Link>
            </li>
            <li>
              <Link href="/access" className="hover:underline">
                {t('accessIssues', {
                  issues: cc.matrices.access.withIssues,
                  total: cc.matrices.access.total,
                })}
              </Link>
            </li>
          </ul>
        </Tile>
        <Tile title={t('team')} href="/staff">
          <p className="text-sm">
            {t('teamLine', { members: cc.team.members, staff: cc.team.activeStaff })}
          </p>
        </Tile>
        <Tile title={t('attackSurface')} href="/monitoring/domains">
          <p className="text-sm">{t('surfaceLine', cc.attackSurface)}</p>
        </Tile>
        <Tile title={t('frameworks')} href="/settings/plan">
          <ul className="space-y-1 text-sm">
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
