import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { KeyRound } from 'lucide-react';
import { can, formatDate, formatDateOnly, listAccess, listMatrixSnapshots } from '@atalaya/core';
import { Card, EmptyState, Table, Td, Th } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import {
  Disclosure,
  EntityForm,
  MatrixVersions,
  PromptAction,
  type FieldSpec,
} from '@/components/registers/client';
import { ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

export const metadata = { title: 'Accesos' };

export default async function AccessPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="access" />;
  const [{ grants, systems, people, campaigns }, snapshots, t, reason] = await Promise.all([
    listAccess(ctx),
    listMatrixSnapshots(ctx, 'access'),
    getTranslations('registers'),
    reasonResolver(ctx),
  ]);
  const write = reason('sgsi:write');
  const tz = ctx.organization.timezone;
  const grantFields: FieldSpec[] = [
    {
      name: 'personId',
      label: t('f.person'),
      type: 'select',
      required: true,
      options: people
        .filter((p) => p.status === 'active')
        .map((p) => ({ value: p.id, label: `${p.firstName} ${p.lastName}` })),
    },
    {
      name: 'systemAssetId',
      label: t('f.system'),
      type: 'select',
      required: true,
      options: systems.map((s) => ({ value: s.id, label: `${s.code} ${s.name}` })),
    },
    { name: 'role', label: t('f.role'), type: 'text', required: true },
    { name: 'grantedAt', label: t('f.grantedAt'), type: 'date' },
    { name: 'evidenceUrl', label: t('f.evidenceUrl'), type: 'url' },
  ];
  return (
    <ModulePage moduleKey="access">
      {systems.length === 0 ? (
        <Card className="text-sm text-muted">
          {t('noSystems')}{' '}
          <Link href="/settings/access" className="text-primary hover:underline">
            →
          </Link>
        </Card>
      ) : (
        <Disclosure summary={t('grant')}>
          <EntityForm
            fields={grantFields}
            url="/api/v1/access"
            submitLabel={t('grant')}
            disabledReason={write}
          />
        </Disclosure>
      )}
      <Disclosure summary={t('versions')}>
        <MatrixVersions
          matrix="access"
          disabledReason={write}
          versions={snapshots.map((s) => ({
            version: s.version,
            label: `${t('version', { version: s.version })} · ${formatDate(s.createdAt, tz)}`,
          }))}
        />
      </Disclosure>
      {grants.length === 0 ? (
        <EmptyState icon={<KeyRound />} title={t('noGrants')} />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{t('f.person')}</Th>
              <Th>{t('f.system')}</Th>
              <Th>{t('f.role')}</Th>
              <Th>{t('f.grantedAt')}</Th>
              <Th>{t('f.revokedAt')}</Th>
              <Th>{t('f.issues')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {grants.map((g) => (
              <tr key={g.id}>
                <Td className="font-medium">
                  {g.person.firstName} {g.person.lastName}
                  {g.person.status === 'inactive' ? (
                    <span className="block text-xs text-muted">{t('personStatus.inactive')}</span>
                  ) : null}
                </Td>
                <Td>{g.system.name}</Td>
                <Td>{g.role}</Td>
                <Td>
                  {formatDateOnly(g.grantedAt)}
                  {g.evidenceUrl ? (
                    <a
                      href={g.evidenceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-xs text-primary hover:underline"
                    >
                      {t('f.evidenceUrl')}
                    </a>
                  ) : null}
                </Td>
                <Td>
                  {formatDateOnly(g.revokedAt)}
                  {g.revocationEvidenceUrl ? (
                    <a
                      href={g.revocationEvidenceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-xs text-primary hover:underline"
                    >
                      {t('f.revocationEvidenceUrl')}
                    </a>
                  ) : null}
                </Td>
                <Td>
                  {g.issues.length === 0 ? (
                    <ToneBadge tone="success">{t('complete')}</ToneBadge>
                  ) : (
                    g.issues.map((i) => (
                      <ToneBadge
                        key={i}
                        tone={i === 'incomplete_offboarding' ? 'danger' : 'warning'}
                      >
                        {t(`gaps.${i}`)}
                      </ToneBadge>
                    ))
                  )}
                </Td>
                <Td className="space-y-1">
                  {!g.revokedAt ? (
                    <PromptAction
                      url={`/api/v1/access/${g.id}/revoke`}
                      label={t('revoke')}
                      field="revocationEvidenceUrl"
                      inputType="url"
                      disabledReason={write}
                    />
                  ) : null}
                  {g.issues.includes('missing_grant_evidence') ? (
                    <Disclosure summary={t('addEvidence')}>
                      <EntityForm
                        fields={[
                          {
                            name: 'evidenceUrl',
                            label: t('f.evidenceUrl'),
                            type: 'url',
                            required: true,
                          },
                        ]}
                        url={`/api/v1/access/${g.id}`}
                        method="PATCH"
                        submitLabel={t('save')}
                        disabledReason={write}
                      />
                    </Disclosure>
                  ) : null}
                  {g.issues.includes('missing_revocation_evidence') ? (
                    <Disclosure summary={t('addEvidence')}>
                      <EntityForm
                        fields={[
                          {
                            name: 'revocationEvidenceUrl',
                            label: t('f.revocationEvidenceUrl'),
                            type: 'url',
                            required: true,
                          },
                        ]}
                        url={`/api/v1/access/${g.id}`}
                        method="PATCH"
                        submitLabel={t('save')}
                        disabledReason={write}
                      />
                    </Disclosure>
                  ) : null}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      <section className="space-y-3" aria-labelledby="campaigns">
        <h2 id="campaigns" className="text-lg font-semibold">
          {t('campaigns')}
        </h2>
        <Disclosure summary={t('newCampaign')}>
          <EntityForm
            fields={[
              { name: 'name', label: t('f.name'), type: 'text', required: true },
              { name: 'startsAt', label: t('f.startsAt'), type: 'date', required: true },
              { name: 'dueAt', label: t('f.dueAt'), type: 'date', required: true },
            ]}
            url="/api/v1/access-reviews"
            submitLabel={t('newCampaign')}
            disabledReason={write}
          />
        </Disclosure>
        <ul className="space-y-2">
          {campaigns.map((c) => {
            const pending = c.items.filter((i) => i.decision === 'pending').length;
            return (
              <li key={c.id}>
                <Link
                  href={`/access/reviews/${c.id}`}
                  className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface p-3 hover:bg-surface-2"
                >
                  <span className="font-medium">{c.name}</span>
                  <ToneBadge tone={c.status === 'open' ? 'primary' : 'success'}>
                    {t(`campaignStatus.${c.status}`)}
                  </ToneBadge>
                  <span className="text-xs text-muted">
                    {formatDateOnly(c.startsAt)} → {formatDateOnly(c.dueAt)} ·{' '}
                    {t('items', { count: c.items.length })} · {t('f.pending')}: {pending}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </ModulePage>
  );
}
