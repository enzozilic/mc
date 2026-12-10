import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { can, formatDateTime, listIntegrations, prepareAws } from '@atalaya/core';
import { buttonVariants, Card } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { AutoRefresh } from '@/components/monitoring/auto-refresh';
import { Disclosure, EntityForm, RowAction } from '@/components/registers/client';
import { ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

export const metadata = { title: 'Integraciones' };

const STATUS_TONE = { connected: 'success', error: 'danger', disconnected: 'neutral' } as const;
/** Variables de entorno de la app de cada proveedor (D-39). */
const APP_ENV: Record<string, string> = {
  github: 'OAUTH_GITHUB',
  google_workspace: 'OAUTH_GOOGLE',
  gcp: 'OAUTH_GOOGLE',
  microsoft_365: 'OAUTH_MICROSOFT',
  azure: 'OAUTH_MICROSOFT',
  slack: 'OAUTH_SLACK',
  jira: 'OAUTH_ATLASSIAN',
};

export default async function IntegrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ connected?: string; error?: string; cause?: string; provider?: string }>;
}) {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'monitoring:read')) return <ModulePage moduleKey="integrations" />;
  const sp = await searchParams;
  const canManage = can(ctx.membership.role, 'integrations:manage');
  const [list, aws, t, terr, reason] = await Promise.all([
    listIntegrations(ctx),
    canManage ? prepareAws(ctx) : Promise.resolve(null),
    getTranslations('monitoring'),
    getTranslations('sgsi.errors'),
    reasonResolver(ctx),
  ]);
  const manage = reason('integrations:manage');
  const tz = ctx.organization.timezone;
  const nameOf = (p?: string) => list.find((i) => i.provider === p)?.name ?? p ?? '';
  const errText = sp.error
    ? terr.has(sp.error as 'forbidden')
      ? terr(sp.error as 'forbidden')
      : sp.error
    : null;
  return (
    <ModulePage moduleKey="integrations">
      <AutoRefresh active={list.some((i) => i.syncing)} />
      {sp.connected ? (
        <p role="status" className="rounded-md bg-success/10 px-3 py-2 text-sm text-success">
          {t('oauthConnected', { name: nameOf(sp.connected) })}
        </p>
      ) : null}
      {errText ? (
        <p role="alert" className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">
          {nameOf(sp.provider)}: {errText}
          {sp.cause ? ` (${sp.cause})` : ''}
        </p>
      ) : null}
      <p className="text-xs text-muted">{t('credentialsEncrypted')}</p>
      <div className="grid gap-4 md:grid-cols-2">
        {list.map((i) => (
          <Card key={i.provider} className="space-y-3" aria-labelledby={`int-${i.provider}`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id={`int-${i.provider}`} className="font-semibold">
                  {i.name}
                </h2>
                <p className="text-xs text-muted">{t(`authMode.${i.auth}`)}</p>
              </div>
              <ToneBadge tone={STATUS_TONE[i.status]}>{t(`status.${i.status}`)}</ToneBadge>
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
                {i.syncing ? (
                  <p className="text-xs text-primary" role="status">
                    {t('syncingGeneric')}
                  </p>
                ) : null}
                {i.account ? (
                  <p>
                    {t('account')}: <span className="font-medium">{i.account}</span> ·{' '}
                    {t('lastSync')}: {formatDateTime(i.lastSyncAt, tz)}
                  </p>
                ) : null}
                {i.devices !== null ? (
                  <p className="text-xs text-muted">{t('gzDevices', { count: i.devices })}</p>
                ) : null}
                {i.lastError ? <p className="text-xs text-danger">{i.lastError}</p> : null}
                <div className="flex flex-wrap gap-2">
                  <RowAction
                    url={`/api/v1/integrations/${i.provider}/sync`}
                    label={t('sync')}
                    disabledReason={manage}
                  />
                  {i.auth === 'oauth' && i.configured ? (
                    <a
                      href={`/api/v1/integrations/${i.provider}/oauth/start`}
                      className={buttonVariants({ variant: 'outline', size: 'sm' })}
                    >
                      {t('reconnect')}
                    </a>
                  ) : null}
                  <RowAction
                    url={`/api/v1/integrations/${i.provider}`}
                    method="DELETE"
                    label={t('disconnect')}
                    confirm={t('confirmDisconnect')}
                    variant="danger"
                    disabledReason={manage}
                  />
                </div>
                {i.provider === 'github' || i.provider === 'jira' ? (
                  <Disclosure summary={i.provider === 'github' ? t('chooseOrg') : t('chooseSite')}>
                    <EntityForm
                      fields={[
                        {
                          name: i.provider === 'github' ? 'org' : 'site',
                          label: i.provider === 'github' ? t('githubOrg') : t('jiraSite'),
                          type: 'text',
                          required: true,
                        },
                      ]}
                      url={`/api/v1/integrations/${i.provider}/target`}
                      method="PATCH"
                      submitLabel={t('save')}
                      disabledReason={manage}
                    />
                  </Disclosure>
                ) : null}
                {i.provider === 'google_workspace' || i.provider === 'microsoft_365' ? (
                  <div className="space-y-1 rounded-md bg-surface-2 p-2 text-xs">
                    <p>{i.syncPeople ? t('peopleSyncOn') : t('peopleSyncOff')}</p>
                    {i.syncPeople && i.people ? (
                      <p className="text-muted">
                        {t('peopleSyncResult', {
                          created: i.people.created,
                          updated: i.people.updated,
                          suspended: i.people.suspended,
                        })}
                      </p>
                    ) : null}
                    <RowAction
                      url={`/api/v1/integrations/${i.provider}/target`}
                      method="PATCH"
                      body={{ syncPeople: !i.syncPeople }}
                      label={i.syncPeople ? t('peopleSyncDisable') : t('peopleSyncEnable')}
                      disabledReason={manage}
                    />
                  </div>
                ) : null}
              </div>
            ) : i.auth === 'oauth' ? (
              i.configured ? (
                manage ? (
                  <p className="text-xs text-muted">{manage}</p>
                ) : (
                  <a
                    href={`/api/v1/integrations/${i.provider}/oauth/start`}
                    className={buttonVariants({ size: 'sm' })}
                  >
                    {t('connectWith', { name: i.name })}
                  </a>
                )
              ) : (
                <p className="rounded-md border border-warning/40 bg-warning/10 p-2 text-xs text-foreground">
                  {t('appMissing', { env: APP_ENV[i.provider] ?? '' })}{' '}
                  <Link href="/help/integraciones" className="underline">
                    {t('setupGuide')}
                  </Link>
                </p>
              )
            ) : i.auth === 'iam_role' ? (
              !i.configured ? (
                <p className="rounded-md border border-warning/40 bg-warning/10 p-2 text-xs text-foreground">
                  {t('awsPlatformMissing')}{' '}
                  <Link href="/help/integraciones" className="underline">
                    {t('setupGuide')}
                  </Link>
                </p>
              ) : aws?.trustPolicy ? (
                <div className="space-y-3">
                  {aws.quickCreateUrl ? (
                    <>
                      <ol className="list-decimal space-y-1 pl-5 text-xs text-muted">
                        <li>{t('awsQuick1')}</li>
                        <li>{t('awsQuick2')}</li>
                        <li>{t('awsQuick3')}</li>
                      </ol>
                      {manage ? (
                        <p className="text-xs text-muted">{manage}</p>
                      ) : (
                        <a
                          href={aws.quickCreateUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={buttonVariants({ size: 'sm' })}
                        >
                          {t('awsQuickButton')}
                        </a>
                      )}
                    </>
                  ) : (
                    <ol className="list-decimal space-y-1 pl-5 text-xs text-muted">
                      <li>
                        <a
                          href="/api/v1/integrations/aws/template"
                          className="text-primary underline"
                        >
                          {t('awsDownload')}
                        </a>{' '}
                        {t('awsManual1')}
                      </li>
                      <li>{t('awsManual2')}</li>
                    </ol>
                  )}
                  <EntityForm
                    fields={[
                      {
                        name: 'roleArn',
                        label: t('awsAccountOrArn'),
                        type: 'text',
                        required: true,
                      },
                    ]}
                    url="/api/v1/integrations/aws"
                    submitLabel={t('connect')}
                    disabledReason={manage}
                  />
                  <Disclosure summary={t('awsAdvanced')}>
                    <p className="mb-2 text-xs text-muted">
                      {t('awsStep3', { policy: aws.managedPolicyArn })}
                    </p>
                    <pre
                      tabIndex={0}
                      aria-label={t('awsTrustPolicy')}
                      className="overflow-x-auto rounded bg-surface-2 p-2 text-xs"
                    >
                      {JSON.stringify(aws.trustPolicy, null, 2)}
                    </pre>
                  </Disclosure>
                </div>
              ) : null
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
            ) : null}

            {i.provider === 'github' && i.status === 'disconnected' ? (
              <Disclosure summary={t('githubTokenAlt')}>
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
