import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import {
  can,
  DomainError,
  formatDateTime,
  getIncident,
  INCIDENT_FLOW,
  listAssets,
  listMembers,
} from '@atalaya/core';
import { Card } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { Disclosure, EntityForm, RowAction } from '@/components/registers/client';
import { ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

const TONE = {
  critical: 'danger',
  high: 'danger',
  medium: 'warning',
  low: 'neutral',
  info: 'neutral',
} as const;

export default async function IncidentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="incidents" />;
  const inc = await getIncident(ctx, id).catch((e) => {
    if (e instanceof DomainError && e.code === 'not_found') notFound();
    throw e;
  });
  const [assets, members, t, tm, reason] = await Promise.all([
    listAssets(ctx),
    can(ctx.membership.role, 'members:read')
      ? listMembers(ctx).then((m) => m.members)
      : Promise.resolve([]),
    getTranslations('ops.incidents'),
    getTranslations('monitoring'),
    reasonResolver(ctx),
  ]);
  const write = reason('sgsi:write');
  const tz = ctx.organization.timezone;
  const idx = INCIDENT_FLOW.indexOf(inc.status);
  const next = INCIDENT_FLOW.slice(idx + 1);
  const actionLabel = (a: string) =>
    a.startsWith('status:')
      ? t(`status.${a.slice(7)}` as 'status.closed')
      : a === 'created'
        ? t('created')
        : t('note');
  return (
    <ModulePage moduleKey="incidents">
      <Link href="/incidents" className="text-sm text-primary hover:underline">
        ← {t('back')}
      </Link>
      <Card className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-mono text-xs text-muted">{inc.code}</p>
            <h2 className="text-xl font-semibold">{inc.title}</h2>
            {inc.description ? (
              <p className="whitespace-pre-line text-sm text-muted">{inc.description}</p>
            ) : null}
            <p className="text-xs text-muted">
              {t('detectedAt')}: {formatDateTime(inc.detectedAt, tz)} · {t('source')}: {inc.source}
              {inc.category ? ` · ${inc.category}` : ''}
            </p>
          </div>
          <div className="flex gap-2">
            <ToneBadge tone={TONE[inc.severity]}>{tm(`severity.${inc.severity}`)}</ToneBadge>
            <ToneBadge tone={inc.status === 'closed' ? 'success' : 'primary'}>
              {t(`status.${inc.status}`)}
            </ToneBadge>
          </div>
        </div>
        <ol className="flex flex-wrap gap-2 text-xs" aria-label={t('timeline')}>
          {INCIDENT_FLOW.map((s, i) => (
            <li
              key={s}
              aria-current={s === inc.status ? 'step' : undefined}
              className={`rounded-md border px-2 py-1 ${i <= idx ? 'border-primary bg-primary/10' : 'border-border text-muted'}`}
            >
              {t(`status.${s}`)}
            </li>
          ))}
        </ol>
        {next.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {next
              .filter((s) => s !== 'closed')
              .map((s) => (
                <RowAction
                  key={s}
                  url={`/api/v1/incidents/${inc.id}/transition`}
                  body={{ to: s }}
                  label={t('advance', { status: t(`status.${s}`) })}
                  disabledReason={write}
                />
              ))}
          </div>
        ) : null}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h3 className="font-semibold">{t('edit')}</h3>
          <EntityForm
            fields={[
              {
                name: 'ownerMembershipId',
                label: t('owner'),
                type: 'select',
                options: members
                  .filter((m) => m.status === 'active')
                  .map((m) => ({ value: m.id, label: m.user.name ?? m.user.email })),
              },
              {
                name: 'assetIds',
                label: t('assets'),
                type: 'multiselect',
                options: assets.map((a) => ({ value: a.id, label: `${a.code} ${a.name}` })),
              },
            ]}
            url={`/api/v1/incidents/${inc.id}`}
            method="PATCH"
            submitLabel={t('save')}
            resetOnSuccess={false}
            initial={{
              ownerMembershipId: inc.owner?.id ?? '',
              assetIds: inc.assets.map((a) => a.asset.id),
            }}
            disabledReason={write}
          />
          <h3 className="pt-2 font-semibold">{t('lessons')}</h3>
          {inc.status !== 'closed' ? (
            <EntityForm
              fields={[
                { name: 'lessonsLearned', label: t('lessons'), type: 'textarea', required: true },
              ]}
              url={`/api/v1/incidents/${inc.id}/transition`}
              submitLabel={t('advance', { status: t('status.closed') })}
              initial={{ lessonsLearned: inc.lessonsLearned ?? '' }}
              resetOnSuccess={false}
              disabledReason={write}
              extraBody={{ to: 'closed' }}
            />
          ) : (
            <p className="whitespace-pre-line text-sm">{inc.lessonsLearned}</p>
          )}
        </Card>
        <Card className="space-y-3">
          <h3 className="font-semibold">{t('timeline')}</h3>
          <Disclosure summary={t('addNote')}>
            <EntityForm
              fields={[{ name: 'note', label: t('note'), type: 'textarea', required: true }]}
              url={`/api/v1/incidents/${inc.id}/notes`}
              submitLabel={t('addNote')}
              disabledReason={write}
            />
          </Disclosure>
          <ul className="space-y-2 text-sm">
            {inc.events.map((e) => (
              <li key={e.id} className="border-l-2 border-border pl-3">
                <span className="text-xs text-muted">{formatDateTime(e.at, tz)}</span> ·{' '}
                <span className="font-medium">{actionLabel(e.action)}</span>
                {e.note ? (
                  <span className="block whitespace-pre-line text-muted">{e.note}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </ModulePage>
  );
}
