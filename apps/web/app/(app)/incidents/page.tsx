import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Siren } from 'lucide-react';
import {
  can,
  formatDateTime,
  listAssets,
  listIncidents,
  listIngestTokens,
  listMembers,
} from '@atalaya/core';
import { Card, EmptyState, Table, Td, Th } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { CreateTokenForm } from '@/components/monitoring/client';
import { ActionSheet, EntityForm, RowAction } from '@/components/registers/client';
import { ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

export const metadata = { title: 'Incidentes' };

const SEVERITY_TONE = {
  critical: 'danger',
  high: 'danger',
  medium: 'warning',
  low: 'neutral',
  info: 'neutral',
} as const;
const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'] as const;

export default async function IncidentsPage() {
  const ctx = await getPageContext();
  const tc = await getTranslations('common');
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="incidents" />;
  const [incidents, assets, members, tokens, t, tm, reason] = await Promise.all([
    listIncidents(ctx),
    listAssets(ctx),
    can(ctx.membership.role, 'members:read')
      ? listMembers(ctx).then((m) => m.members)
      : Promise.resolve([]),
    can(ctx.membership.role, 'monitoring:read')
      ? listIngestTokens(ctx, 'incidents')
      : Promise.resolve([]),
    getTranslations('ops.incidents'),
    getTranslations('monitoring'),
    reasonResolver(ctx),
  ]);
  const write = reason('sgsi:write');
  const tz = ctx.organization.timezone;
  return (
    <ModulePage
      moduleKey="incidents"
      actions={
        <>
          <ActionSheet label={t('new')}>
            <EntityForm
              fields={[
                { name: 'title', label: t('title'), type: 'text', required: true },
                {
                  name: 'severity',
                  label: t('severity'),
                  type: 'select',
                  required: true,
                  options: SEVERITIES.map((s) => ({ value: s, label: tm(`severity.${s}`) })),
                },
                { name: 'category', label: t('category'), type: 'text' },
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
                { name: 'description', label: t('description'), type: 'textarea' },
              ]}
              url="/api/v1/incidents"
              submitLabel={t('new')}
              disabledReason={write}
            />
          </ActionSheet>
        </>
      }
    >
      {incidents.length === 0 ? (
        <EmptyState icon={<Siren />} title={t('empty')} />
      ) : (
        <Table searchLabel={tc('searchTable')} sticky>
          <thead>
            <tr>
              <Th>{t('code')}</Th>
              <Th>{t('title')}</Th>
              <Th>{t('severity')}</Th>
              <Th>{t('detectedAt')}</Th>
              <Th>{t('owner')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {incidents.map((i) => (
              <tr key={i.id}>
                <Td className="font-mono text-xs">{i.code}</Td>
                <Td>
                  <Link
                    href={`/incidents/${i.id}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {i.title}
                  </Link>
                  <span className="block text-xs text-muted">
                    {i.assets.map((a) => a.asset.code).join(', ')}
                  </span>
                </Td>
                <Td>
                  <ToneBadge tone={SEVERITY_TONE[i.severity]}>
                    {tm(`severity.${i.severity}`)}
                  </ToneBadge>
                </Td>
                <Td className="text-xs">{formatDateTime(i.detectedAt, tz)}</Td>
                <Td>
                  {i.owner ? (
                    (i.owner.user.name ?? i.owner.user.email)
                  ) : (
                    <span className="text-warning">{t('noOwner')}</span>
                  )}
                </Td>
                <Td>
                  <ToneBadge tone={i.status === 'closed' ? 'success' : 'primary'}>
                    {t(`status.${i.status}`)}
                  </ToneBadge>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {can(ctx.membership.role, 'monitoring:read') ? (
        <Card className="space-y-2">
          <h2 className="font-semibold">{t('tokens')}</h2>
          <p className="text-xs text-muted">{t('ingestHelp')}</p>
          <pre
            tabIndex={0}
            aria-label="JSON"
            className="overflow-x-auto rounded bg-surface-2 p-2 text-xs"
          >
            {'{ "incidents": [{ "title": "…", "severity": "high", "description": "…" }] }'}
          </pre>
          <CreateTokenForm kind="incidents" disabledReason={reason('monitoring:manage')} />
          <ul className="space-y-1 text-sm">
            {tokens.map((tk) => (
              <li key={tk.id} className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{tk.name}</span>
                {tk.revokedAt ? (
                  <ToneBadge tone="neutral">{tm('revoked')}</ToneBadge>
                ) : (
                  <RowAction
                    url={`/api/v1/monitoring/tokens/${tk.id}`}
                    method="DELETE"
                    label={tm('revoke')}
                    variant="danger"
                    disabledReason={reason('monitoring:manage')}
                  />
                )}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </ModulePage>
  );
}
