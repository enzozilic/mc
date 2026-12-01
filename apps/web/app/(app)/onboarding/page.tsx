import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { CheckCircle2, Circle } from 'lucide-react';
import { can, getOnboarding, ONBOARDING_BLOCKS } from '@atalaya/core';
import { buttonVariants, Card } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { RowAction } from '@/components/registers/client';
import { ProgressBar } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

export const metadata = { title: 'Primeros pasos' };

export default async function OnboardingPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'onboarding:read')) return <ModulePage moduleKey="onboarding" />;
  const [ob, t, reason] = await Promise.all([
    getOnboarding(ctx),
    getTranslations('workspace.onboarding'),
    reasonResolver(ctx),
  ]);
  const write = reason('sgsi:write');
  const percent = Math.floor((ob.done / ob.total) * 100);
  const progress = t('progress', { done: ob.done, total: ob.total, blocks: ob.blocksDone });
  return (
    <ModulePage moduleKey="onboarding">
      <Card className="space-y-2">
        <p className="text-sm font-medium">{progress}</p>
        <ProgressBar percent={percent} label={progress} />
      </Card>
      {ONBOARDING_BLOCKS.map((block, i) => {
        const steps = ob.steps.filter((s) => s.block === block);
        return (
          <section key={block} className="space-y-2" aria-labelledby={`block-${block}`}>
            <h2 id={`block-${block}`} className="text-lg font-semibold">
              {i + 1}. {t(`blocks.${block}`)}{' '}
              <span className="text-sm font-normal text-muted">
                {steps.filter((s) => s.done).length}/{steps.length}
              </span>
            </h2>
            <ul className="space-y-2">
              {steps.map((s) => (
                <li
                  key={s.key}
                  className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface p-3"
                >
                  {s.done ? (
                    <CheckCircle2 aria-hidden className="size-5 text-success" />
                  ) : (
                    <Circle aria-hidden className="size-5 text-muted" />
                  )}
                  <span className={`flex-1 ${s.done ? 'text-muted line-through' : 'font-medium'}`}>
                    {t(`steps.${s.key}`)}
                  </span>
                  {s.done ? (
                    <span className="text-xs text-muted">
                      {s.completedBy === 'auto' ? t('doneAuto') : t('doneManual')}
                    </span>
                  ) : (
                    <>
                      <Link href={s.href} className={buttonVariants({ size: 'sm' })}>
                        {t('go')}
                      </Link>
                      <RowAction
                        url={`/api/v1/onboarding/${s.key}`}
                        label={t('markDone')}
                        disabledReason={write}
                      />
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </ModulePage>
  );
}
