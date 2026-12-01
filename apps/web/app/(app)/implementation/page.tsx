import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { can, getImplementationOverview } from '@atalaya/core';
import { Card } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { ACTIVITY_TONE, ProgressBar, ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';

export const metadata = { title: 'Implementación' };

export default async function ImplementationPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="implementation" />;
  const [overview, t, ts] = await Promise.all([
    getImplementationOverview(ctx),
    getTranslations('sgsi.ui'),
    getTranslations('sgsi.states'),
  ]);
  const p = overview.progress;
  return (
    <ModulePage moduleKey="implementation">
      <Card className="space-y-2">
        <p className="text-sm font-medium">
          {t('progress', { done: p.done, total: p.total, percent: p.percent })}
        </p>
        <ProgressBar
          percent={p.percent}
          label={t('progress', { done: p.done, total: p.total, percent: p.percent })}
        />
      </Card>
      {overview.phases.map((phase) => (
        <section key={phase.number} className="space-y-3" aria-labelledby={`phase-${phase.number}`}>
          <div className="flex items-baseline justify-between gap-4">
            <h2 id={`phase-${phase.number}`} className="text-lg font-semibold">
              {phase.number}. {phase.name}
            </h2>
            <span className="text-sm text-muted">
              {t('progress', {
                done: phase.progress.done,
                total: phase.progress.total,
                percent: phase.progress.percent,
              })}
            </span>
          </div>
          <ul className="grid gap-3 md:grid-cols-2">
            {phase.activities.map((a) => (
              <li key={a.id}>
                <Link
                  href={`/implementation/${a.id}`}
                  className="block rounded-lg border border-border bg-surface p-4 hover:bg-surface-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-medium">{a.title}</span>
                    <ToneBadge tone={a.disabled ? 'neutral' : ACTIVITY_TONE[a.state]!}>
                      {a.disabled ? t('disabled') : ts(a.state)}
                    </ToneBadge>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {a.step ? t('step', { step: a.step }) : ts('done')} ·{' '}
                    {a.requirementCodes.join(', ')}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </ModulePage>
  );
}
