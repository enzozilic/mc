import { getTranslations } from 'next-intl/server';
import { Laptop } from 'lucide-react';
import { can, formatDateTime, listDevices, listIntegrations } from '@atalaya/core';
import Link from 'next/link';
import { Card, EmptyState, Table, Td, Th } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { CreateTokenForm } from '@/components/monitoring/client';
import { OUTCOME_TONE } from '@/components/monitoring/results';
import { ActionSheet, EntityForm, PatchSelect, RowAction } from '@/components/registers/client';
import { ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';
import { AutoRefresh } from '@/components/monitoring/auto-refresh';

export const metadata = { title: 'Dispositivos' };

const COLUMNS = [
  ['device.disk_encryption', 'disk'],
  ['device.antivirus', 'av'],
  ['device.up_to_date', 'updates'],
  ['device.screen_lock', 'lock'],
] as const;

export default async function DevicesPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'monitoring:read')) return <ModulePage moduleKey="devices" />;
  const [{ devices, tokens, people }, integrations, t, reason] = await Promise.all([
    listDevices(ctx),
    listIntegrations(ctx),
    getTranslations('monitoring'),
    reasonResolver(ctx),
  ]);
  const manage = reason('monitoring:manage');
  const tz = ctx.organization.timezone;
  const gz = integrations.find((i) => i.provider === 'mdm');
  const tri = ['true', 'false'].map((v) => ({
    value: v,
    label: v === 'true' ? t('yes') : t('no'),
  }));
  return (
    <ModulePage
      moduleKey="devices"
      actions={
        <>
          <ActionSheet label={t('addDevice')}>
            <ManualDeviceForm
              tri={tri}
              disabledReason={manage}
              labels={{
                hostname: t('hostname'),
                os: t('os'),
                ownerEmail: t('ownerEmail'),
                disk: t('disk'),
                av: t('av'),
                updates: t('updates'),
                lock: t('lock'),
                save: t('addDevice'),
              }}
            />
          </ActionSheet>
        </>
      }
    >
      <Card className="space-y-1">
        <h2 className="font-semibold">{t('gzPanel')}</h2>
        <AutoRefresh active={Boolean(gz?.syncing)} />
        {gz && gz.status !== 'disconnected' ? (
          <>
            {gz.syncing ? (
              <p className="text-sm text-primary" role="status">
                {t('syncing')}
              </p>
            ) : null}
            <p className="text-sm">
              {t('gzConnected', {
                account: gz.account ?? '',
                date: formatDateTime(gz.lastSyncAt, tz),
              })}
              {gz.devices !== null ? ` · ${t('gzDevices', { count: gz.devices })}` : ''}
            </p>
            {gz.lastError ? <p className="text-xs text-danger">{gz.lastError}</p> : null}
            <p className="text-xs text-muted">{t('gzScreenLock')}</p>
          </>
        ) : (
          <p className="text-sm text-muted">
            {t('gzNotConnected')}{' '}
            <Link href="/settings/integrations" className="text-primary underline">
              {t('goIntegrations')}
            </Link>
          </p>
        )}
      </Card>
      {devices.length === 0 ? (
        <EmptyState icon={<Laptop />} title={t('noDevices')} />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{t('device')}</Th>
              <Th>{t('owner')}</Th>
              {COLUMNS.map(([, k]) => (
                <Th key={k}>{t(k)}</Th>
              ))}
              <Th>{t('lastSeen')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {devices.map((d) => (
              <tr key={d.id}>
                <Td>
                  <span className="font-medium">{d.hostname}</span>
                  <span className="block text-xs text-muted">
                    {[d.os, d.source].filter(Boolean).join(' · ')}
                  </span>
                </Td>
                <Td>
                  <PatchSelect
                    url={`/api/v1/monitoring/devices/${d.id}`}
                    field="personId"
                    value={d.personId}
                    label={`${t('owner')} · ${d.hostname}`}
                    emptyLabel={t('noOwner')}
                    options={people.map((p) => ({
                      value: p.id,
                      label: `${p.firstName} ${p.lastName}`,
                    }))}
                    disabledReason={manage}
                  />
                </Td>
                {COLUMNS.map(([key, k]) => {
                  const r = d.checks.find((c) => c.checkKey === key);
                  return (
                    <Td key={k}>
                      {r ? (
                        <ToneBadge tone={OUTCOME_TONE[r.status]}>
                          {t(`outcome.${r.status}`)}
                        </ToneBadge>
                      ) : (
                        '—'
                      )}
                    </Td>
                  );
                })}
                <Td className="text-xs">{formatDateTime(d.lastSeenAt, tz)}</Td>
                <Td>
                  <RowAction
                    url={`/api/v1/monitoring/devices/${d.id}`}
                    method="DELETE"
                    label={t('remove')}
                    variant="danger"
                    disabledReason={manage}
                  />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Card className="space-y-3">
        <h2 className="font-semibold">
          {t('altIngest')} · {t('tokens')}
        </h2>
        <p className="text-xs text-muted">{t('ingestHelp')}</p>
        <pre
          tabIndex={0}
          aria-label="JSON"
          className="overflow-x-auto rounded bg-surface-2 p-2 text-xs"
        >
          {
            '{ "devices": [{ "hostname": "…", "os": "…", "ownerEmail": "…", "diskEncrypted": true, "antivirus": true, "upToDate": true, "screenLock": true }] }'
          }
        </pre>
        <CreateTokenForm disabledReason={manage} />
        <ul className="space-y-1 text-sm">
          {tokens.map((tk) => (
            <li key={tk.id} className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{tk.name}</span>
              <span className="text-xs text-muted">
                {t('lastUsed')}: {formatDateTime(tk.lastUsedAt, tz)}
              </span>
              {tk.revokedAt ? (
                <ToneBadge tone="neutral">{t('revoked')}</ToneBadge>
              ) : (
                <RowAction
                  url={`/api/v1/monitoring/tokens/${tk.id}`}
                  method="DELETE"
                  label={t('revoke')}
                  variant="danger"
                  disabledReason={manage}
                />
              )}
            </li>
          ))}
        </ul>
      </Card>
    </ModulePage>
  );
}

/** El formulario manual envía booleanos; EntityForm trabaja con strings, así que se adapta aquí. */
function ManualDeviceForm({
  tri,
  disabledReason,
  labels,
}: {
  tri: { value: string; label: string }[];
  disabledReason: string | null;
  labels: Record<
    'hostname' | 'os' | 'ownerEmail' | 'disk' | 'av' | 'updates' | 'lock' | 'save',
    string
  >;
}) {
  return (
    <EntityForm
      fields={[
        { name: 'hostname', label: labels.hostname, type: 'text', required: true },
        { name: 'os', label: labels.os, type: 'text' },
        { name: 'ownerEmail', label: labels.ownerEmail, type: 'email' },
        { name: 'diskEncrypted', label: labels.disk, type: 'select', options: tri },
        { name: 'antivirus', label: labels.av, type: 'select', options: tri },
        { name: 'upToDate', label: labels.updates, type: 'select', options: tri },
        { name: 'screenLock', label: labels.lock, type: 'select', options: tri },
      ]}
      url="/api/v1/monitoring/devices"
      submitLabel={labels.save}
      disabledReason={disabledReason}
    />
  );
}
