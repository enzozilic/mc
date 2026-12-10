import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { can, formatDateOnly, listTrainings, parseRecurrence, RECURRENCES } from '@atalaya/core';
import { Card } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { ActionSheet, EntityForm } from '@/components/registers/client';
import { ProgressBar, ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

export const metadata = { title: 'Capacitaciones' };

export default async function TrainingsPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="trainings" />;
  const [{ trainings, campaigns, departments }, t, reason] = await Promise.all([
    listTrainings(ctx),
    getTranslations('ops.trainings'),
    reasonResolver(ctx),
  ]);
  const write = reason('sgsi:write');
  return (
    <ModulePage moduleKey="trainings">
      <section className="space-y-3" aria-labelledby="catalog">
        <h2 id="catalog" className="text-lg font-semibold">
          {t('catalog')}
        </h2>
        <ul className="grid gap-3 md:grid-cols-2">
          {trainings.map((tr) => (
            <li key={tr.id} className="rounded-md border border-border bg-surface p-3">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{tr.title}</span>
                <ToneBadge tone={tr.organizationId ? 'primary' : 'neutral'}>
                  {tr.organizationId ? t('own') : t('global')}
                </ToneBadge>
              </div>
              {tr.description ? <p className="text-xs text-muted">{tr.description}</p> : null}
              <p className="text-xs text-muted">
                {t('questions', { count: tr._count.questions })} ·{' '}
                {t('passing', { score: tr.passingScore })}
              </p>
            </li>
          ))}
        </ul>
        <ActionSheet label={t('newTraining')} variant="secondary" size="sm">
          <EntityForm
            fields={[
              { name: 'title', label: t('title'), type: 'text', required: true },
              { name: 'passingScore', label: t('passingScore'), type: 'number', min: 50, max: 100 },
              { name: 'videoUrl', label: t('videoUrl'), type: 'url' },
              { name: 'description', label: t('description'), type: 'textarea' },
              { name: 'content', label: t('content'), type: 'textarea' },
              {
                name: 'quizText',
                label: `${t('quiz')} — ${t('quizHelp')}`,
                type: 'textarea',
                required: true,
              },
            ]}
            url="/api/v1/trainings"
            submitLabel={t('create')}
            initial={{ passingScore: '80' }}
            disabledReason={write}
          />
        </ActionSheet>
      </section>

      <section className="space-y-3" aria-labelledby="campaigns">
        <h2 id="campaigns" className="text-lg font-semibold">
          {t('campaigns')}
        </h2>
        <ActionSheet label={t('newCampaign')} variant="secondary" size="sm">
          <EntityForm
            fields={[
              {
                name: 'trainingId',
                label: t('training'),
                type: 'select',
                required: true,
                options: trainings.map((tr) => ({ value: tr.id, label: tr.title })),
              },
              { name: 'name', label: t('name'), type: 'text', required: true },
              { name: 'dueAt', label: t('dueAt'), type: 'date' },
              {
                name: 'recurrence',
                label: t('recurrence'),
                type: 'select',
                options: RECURRENCES.map((r) => ({ value: r, label: t(`every.${r}`) })),
              },
              {
                name: 'departmentIds',
                label: t('departments'),
                type: 'multiselect',
                options: departments.map((d) => ({ value: d.id, label: d.name })),
              },
            ]}
            url="/api/v1/training-campaigns"
            submitLabel={t('launch')}
            disabledReason={write}
          />
        </ActionSheet>
        {campaigns.length === 0 ? <p className="text-sm text-muted">{t('noCampaigns')}</p> : null}
        <ul className="space-y-2">
          {campaigns.map((c) => {
            const passed = c.assignments.filter((a) => a.status === 'passed').length;
            const total = c.assignments.length;
            return (
              <li key={c.id}>
                <Card className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/trainings/campaigns/${c.id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {c.name}
                    </Link>
                    <span className="text-xs text-muted">
                      {c.training.title}
                      {c.dueAt ? ` · ${t('dueAt')}: ${formatDateOnly(c.dueAt)}` : ''}
                      {parseRecurrence(c.recurrence)
                        ? ` · ${t('repeats', { every: t(`every.${parseRecurrence(c.recurrence)!.every}`) })}`
                        : ''}
                    </span>
                  </div>
                  <ProgressBar
                    percent={total ? Math.floor((passed / total) * 100) : 0}
                    label={c.name}
                  />
                  <p className="text-xs text-muted">{t('progress', { passed, total })}</p>
                </Card>
              </li>
            );
          })}
        </ul>
      </section>
    </ModulePage>
  );
}
