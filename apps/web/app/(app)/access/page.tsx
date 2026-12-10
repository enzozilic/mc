import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { KeyRound } from 'lucide-react';
import {
  ACCESS_SYSTEM_TYPES,
  can,
  formatDate,
  formatDateOnly,
  getRegisterSettings,
  listAccess,
  listAssets,
  listMatrixSnapshots,
} from '@atalaya/core';
import { EmptyState, Table, Td, Th } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import {
  Disclosure,
  EntityForm,
  MatrixVersions,
  RowAction,
  PromptAction,
  ActionSheet,
} from '@/components/registers/client';
import { ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

export const metadata = { title: 'Accesos' };

export default async function AccessPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="access" />;
  const [{ grants, systems, people, campaigns }, assets, settings, snapshots, t, reason] =
    await Promise.all([
      listAccess(ctx),
      listAssets(ctx),
      getRegisterSettings(ctx),
      listMatrixSnapshots(ctx, 'access'),
      getTranslations('registers'),
      reasonResolver(ctx),
    ]);
  const write = reason('sgsi:write');
  const tz = ctx.organization.timezone;
  const isSystemType = (type: string) => (ACCESS_SYSTEM_TYPES as readonly string[]).includes(type);
  const eligible = assets.filter((a) => isSystemType(a.type) && !a.inAccessMatrix);
  const systemTypes = ACCESS_SYSTEM_TYPES.filter((v) => settings.assetTypes.includes(v));
  const activePeople = people.filter((p) => p.status === 'active');
  const bySystem = new Map<string, typeof grants>();
  for (const g of grants)
    bySystem.set(g.systemAssetId, [...(bySystem.get(g.systemAssetId) ?? []), g]);
  const orphan = grants.filter((g) => !systems.some((s) => s.id === g.systemAssetId));

  const grantRow = (g: (typeof grants)[number]) => (
    <tr key={g.id}>
      <Td className="font-medium">
        {g.person.firstName} {g.person.lastName}
        {g.person.status === 'inactive' ? (
          <span className="block text-xs text-muted">{t('personStatus.inactive')}</span>
        ) : null}
      </Td>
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
            <ToneBadge key={i} tone={i === 'incomplete_offboarding' ? 'danger' : 'warning'}>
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
                { name: 'evidenceUrl', label: t('f.evidenceUrl'), type: 'url', required: true },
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
  );

  const grantTable = (list: typeof grants) => (
    <Table>
      <thead>
        <tr>
          <Th>{t('f.person')}</Th>
          <Th>{t('f.role')}</Th>
          <Th>{t('f.grantedAt')}</Th>
          <Th>{t('f.revokedAt')}</Th>
          <Th>{t('f.issues')}</Th>
          <Th />
        </tr>
      </thead>
      <tbody>{list.map(grantRow)}</tbody>
    </Table>
  );

  return (
    <ModulePage
      moduleKey="access"
      actions={
        <>
          <ActionSheet label={t('versions')} variant="secondary" icon="none">
            <MatrixVersions
              matrix="access"
              disabledReason={write}
              versions={snapshots.map((s) => ({
                version: s.version,
                label: `${t('version', { version: s.version })} · ${formatDate(s.createdAt, tz)}`,
              }))}
            />
          </ActionSheet>
          <ActionSheet label={t('addSystem')}>
            <div className="space-y-4">
              {eligible.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold">{t('includeExisting')}</h3>
                  <ul className="space-y-1">
                    {eligible.map((a) => (
                      <li key={a.id} className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-mono text-xs text-muted">{a.code}</span>
                        <span>{a.name}</span>
                        <ToneBadge tone="primary">{t(`assetType.${a.type}`)}</ToneBadge>
                        <RowAction
                          url={`/api/v1/assets/${a.id}`}
                          method="PATCH"
                          body={{ inAccessMatrix: true }}
                          label={t('include')}
                          disabledReason={write}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">{t('createSystem')}</h3>
                <EntityForm
                  fields={[
                    { name: 'name', label: t('f.name'), type: 'text', required: true },
                    {
                      name: 'type',
                      label: t('f.type'),
                      type: 'select',
                      required: true,
                      options: systemTypes.map((v) => ({ value: v, label: t(`assetType.${v}`) })),
                    },
                  ]}
                  url="/api/v1/assets"
                  extraBody={{ inAccessMatrix: true }}
                  submitLabel={t('newAsset')}
                  disabledReason={write}
                />
                <p className="text-xs text-muted">{t('createSystemHelp')}</p>
              </div>
            </div>
          </ActionSheet>
        </>
      }
    >
      {systems.length === 0 ? <EmptyState icon={<KeyRound />} title={t('noSystems')} /> : null}

      {systems.map((s) => {
        const list = bySystem.get(s.id) ?? [];
        const withAccess = new Set(list.filter((g) => !g.revokedAt).map((g) => g.personId));
        const candidates = activePeople.filter((p) => !withAccess.has(p.id));
        return (
          <section
            key={s.id}
            aria-labelledby={`system-${s.id}`}
            className="space-y-3 rounded-lg border border-border bg-surface p-4"
          >
            <header className="flex flex-wrap items-baseline gap-2">
              <h2 id={`system-${s.id}`} className="text-lg font-semibold">
                {s.name}
              </h2>
              <span className="font-mono text-xs text-muted">{s.code}</span>
              <ToneBadge tone="primary">{t(`assetType.${s.type}`)}</ToneBadge>
              <span className="text-xs text-muted">
                {t('activeGrants', { count: withAccess.size })}
              </span>
            </header>
            <ActionSheet label={t('addPeople')} variant="secondary" size="sm">
              {candidates.length === 0 ? (
                <p className="text-sm text-muted">{t('everyoneHasAccess')}</p>
              ) : (
                <EntityForm
                  fields={[
                    {
                      name: 'personIds',
                      label: t('f.people'),
                      type: 'multiselect',
                      options: candidates.map((p) => ({
                        value: p.id,
                        label: `${p.firstName} ${p.lastName}`,
                      })),
                    },
                    { name: 'role', label: t('f.role'), type: 'text', required: true },
                    { name: 'grantedAt', label: t('f.grantedAt'), type: 'date' },
                    { name: 'evidenceUrl', label: t('f.evidenceUrl'), type: 'url' },
                  ]}
                  url={`/api/v1/access/systems/${s.id}/grants`}
                  submitLabel={t('grant')}
                  disabledReason={write}
                />
              )}
            </ActionSheet>
            {list.length === 0 ? (
              <p className="text-sm text-muted">{t('noGrantsForSystem')}</p>
            ) : (
              grantTable(list)
            )}
          </section>
        );
      })}

      {orphan.length > 0 ? (
        <section aria-labelledby="orphan-grants" className="space-y-3">
          <h2 id="orphan-grants" className="text-lg font-semibold">
            {t('otherSystems')}
          </h2>
          {grantTable(orphan)}
        </section>
      ) : null}

      <section className="space-y-3" aria-labelledby="campaigns">
        <h2 id="campaigns" className="text-lg font-semibold">
          {t('campaigns')}
        </h2>
        <ActionSheet label={t('newCampaign')} variant="secondary" size="sm">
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
        </ActionSheet>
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
