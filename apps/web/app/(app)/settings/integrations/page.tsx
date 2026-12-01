import { getTranslations } from 'next-intl/server';
import { can, formatDateTime, listIntegrations } from '@atalaya/core';
import { Card } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { Disclosure, EntityForm, RowAction } from '@/components/registers/client';
import { ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';
import { AutoRefresh } from '@/components/monitoring/auto-refresh';

export const metadata = { title: 'Integraciones' };

const STATUS_TONE = { connected: 'success', error: 'danger', disconnected: 'neutral' } as const;

export default async function IntegrationsPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'monitoring:read')) return <ModulePage moduleKey="integrations" />;
  const [list, t, reason] = await Promise.all([
    listIntegrations(ctx),
    getTranslations('monitoring'),
    reasonResolver(ctx),
  ]);
  const manage = reason('integrations:manage');
  const tz = ctx.organization.timezone;
  return (
    <ModulePage moduleKey="integrations">
      <AutoRefresh active={list.some((i) => i.syncing)} />
      <p className="text-xs text-muted">{t('credentialsEncrypted')}</p>
      <div className="grid gap-4 md:grid-cols-2">
        {list.map((i) => (
          <Card key={i.provider} className="space-y-3" aria-labelledby={`int-${i.provider}`}>
            <div className="flex items-start justify-between gap-2">
              <h2 id={`int-${i.provider}`} className="font-semibold">
                {i.name}
              </h2>
              {i.available ? (
                <ToneBadge tone={STATUS_TONE[i.status]}>{t(`status.${i.status}`)}</ToneBadge>
              ) : (
                <ToneBadge tone="neutral">{t('comingSoon')}</ToneBadge>
              )}
            </div>
            {i.checks.length > 0 ? (
              <ul className="list-disc pl-5 text-xs text-muted">
                {i.checks.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            ) : null}
            {i.status !== 'disconnected' ? (
              <div className="space-y-2 text-sm">
                <p>
                  {t('account')}: <span className="font-medium">{i.account}</span> · {t('lastSync')}
                  : {formatDateTime(i.lastSyncAt, tz)}
                </p>
                {i.syncing ? (
                  <p className="text-xs text-primary" role="status">
                    {t('syncing')}
                  </p>
                ) : null}
                {i.devices !== null ? (
                  <p className="text-xs text-muted">{t('gzDevices', { count: i.devices })}</p>
                ) : null}
                {i.lastError ? <p className="text-xs text-danger">{i.lastError}</p> : null}
                <div className="flex gap-2">
                  <RowAction
                    url={`/api/v1/integrations/${i.provider}/sync`}
                    label={t('sync')}
                    disabledReason={manage}
                  />
                  <RowAction
                    url={`/api/v1/integrations/${i.provider}`}
                    method="DELETE"
                    label={t('disconnect')}
                    confirm={t('confirmDisconnect')}
                    variant="danger"
                    disabledReason={manage}
                  />
                </div>
              </div>
            ) : i.provider === 'mdm' ? (
              <Disclosure summary={t('connect')}>
                <p className="mb-2 text-xs text-muted">{t('gzHelp')}</p>
                <EntityForm
                  fields={[
                    { name: 'host', label: t('gzHost'), type: 'text', required: true },
                    { name: 'apiKey', label: t('gzKey'), type: 'password', required: true },
                  ]}
                  url="/api/v1/integrations/mdm"
                  submitLabel={t('connect')}
                  disabledReason={manage}
                />
              </Disclosure>
            ) : i.provider === 'github' ? (
              <Disclosure summary={t('connect')}>
                <p className="mb-2 text-xs text-muted">{t('githubHelp')}</p>
                <EntityForm
                  fields={[
                    { name: 'org', label: t('githubOrg'), type: 'text', required: true },
                    { name: 'token', label: t('githubToken'), type: 'password', required: true },
                  ]}
                  url="/api/v1/integrations/github"
                  submitLabel={t('connect')}
                  disabledReason={manage}
                />
              </Disclosure>
            ) : null}
          </Card>
        ))}
      </div>
    </ModulePage>
  );
}
