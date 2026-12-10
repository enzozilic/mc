import { getTranslations } from 'next-intl/server';
import { ShieldAlert } from 'lucide-react';
import {
  ASSET_TYPES,
  can,
  formatDate,
  listAssets,
  listMatrixSnapshots,
  listRiskSuggestions,
  listRisks,
  listStaff,
} from '@atalaya/core';
import { Card, EmptyState, Table, Td, Th } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import {
  Disclosure,
  EntityForm,
  MatrixVersions,
  RowAction,
  type FieldSpec,
  ActionSheet,
  RowMenu,
} from '@/components/registers/client';
import { RiskHeatmap } from '@/components/registers/heatmap';
import { ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

export const metadata = { title: 'Riesgos' };

const LEVEL_TONE = {
  low: 'success',
  medium: 'warning',
  high: 'danger',
  critical: 'danger',
} as const;

export default async function RisksPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="risks" />;
  const [{ risks, config }, assets, [people], snapshots, t, reason, suggestions] =
    await Promise.all([
      listRisks(ctx),
      listAssets(ctx),
      listStaff(ctx),
      listMatrixSnapshots(ctx, 'risks'),
      getTranslations('registers'),
      reasonResolver(ctx),
      listRiskSuggestions(ctx),
    ]);
  const write = reason('sgsi:write');
  const tc = await getTranslations('common');
  const personOpts = people
    .filter((p) => p.status === 'active')
    .map((p) => ({ value: p.id, label: `${p.firstName} ${p.lastName}` }));
  const scale = { min: 1, max: config.size };
  const fields: FieldSpec[] = [
    { name: 'name', label: t('f.name'), type: 'text', required: true },
    { name: 'ownerPersonId', label: t('f.owner'), type: 'select', options: personOpts },
    {
      name: 'assetTypes',
      label: t('f.assetTypes'),
      type: 'multiselect',
      options: ASSET_TYPES.map((v) => ({ value: v, label: t(`assetType.${v}`) })),
    },
    {
      name: 'assetIds',
      label: t('f.assets'),
      type: 'multiselect',
      options: assets.map((a) => ({ value: a.id, label: `${a.code} ${a.name}` })),
    },
    { name: 'inherentImpact', label: t('f.inherentImpact'), type: 'number', ...scale },
    { name: 'inherentProbability', label: t('f.inherentProbability'), type: 'number', ...scale },
    {
      name: 'treatment',
      label: t('f.treatment'),
      type: 'select',
      options: (['mitigate', 'accept', 'transfer', 'avoid'] as const).map((v) => ({
        value: v,
        label: t(`treatment.${v}`),
      })),
    },
    { name: 'controlCodes', label: t('f.controls'), type: 'list', placeholder: '8.24, 5.15' },
    {
      name: 'treatmentResponsibleId',
      label: t('f.treatmentResponsible'),
      type: 'select',
      options: personOpts,
    },
    { name: 'treatmentDueDate', label: t('f.treatmentDueDate'), type: 'date' },
    { name: 'residualImpact', label: t('f.residualImpact'), type: 'number', ...scale },
    { name: 'residualProbability', label: t('f.residualProbability'), type: 'number', ...scale },
    { name: 'description', label: t('f.description'), type: 'textarea' },
    { name: 'treatmentPlan', label: t('f.treatmentPlan'), type: 'textarea' },
  ];
  const score = (s: number | null, l: keyof typeof LEVEL_TONE | null) =>
    s == null || !l ? (
      '—'
    ) : (
      <ToneBadge tone={LEVEL_TONE[l]}>{`${s} · ${t(`level.${l}`)}`}</ToneBadge>
    );

  return (
    <ModulePage
      moduleKey="risks"
      actions={
        <>
          <ActionSheet label={t('versions')} variant="secondary" icon="none">
            <MatrixVersions
              matrix="risks"
              disabledReason={write}
              versions={snapshots.map((s) => ({
                version: s.version,
                label: `${t('version', { version: s.version })} · ${formatDate(s.createdAt, ctx.organization.timezone)}`,
              }))}
            />
          </ActionSheet>
          <ActionSheet label={t('newRisk')}>
            <EntityForm
              fields={fields}
              url="/api/v1/risks"
              submitLabel={t('newRisk')}
              disabledReason={write}
            />
          </ActionSheet>
        </>
      }
    >
      <p className="text-xs text-muted">{t('scaleHelp')}</p>
      {risks.length > 0 ? (
        <Card className="grid gap-6 md:grid-cols-2">
          {(['inherent', 'residual'] as const).map((k) => (
            <RiskHeatmap
              key={k}
              title={t(`heatmap.${k}`)}
              config={config}
              labels={{
                impact: t('heatmap.impact'),
                probability: t('heatmap.probability'),
                unrated: (count) => t('heatmap.unrated', { count }),
                levels: {
                  low: t('level.low'),
                  medium: t('level.medium'),
                  high: t('level.high'),
                  critical: t('level.critical'),
                },
              }}
              risks={risks.map((r) => ({
                id: r.id,
                code: r.code,
                name: r.name,
                impact: k === 'inherent' ? r.inherentImpact : r.residualImpact,
                probability: k === 'inherent' ? r.inherentProbability : r.residualProbability,
              }))}
            />
          ))}
        </Card>
      ) : null}
      {risks.length === 0 ? (
        <EmptyState icon={<ShieldAlert />} title={t('noRisks')} />
      ) : (
        <Table searchLabel={tc('searchTable')} sticky>
          <thead>
            <tr>
              <Th>{t('f.code')}</Th>
              <Th>{t('f.name')}</Th>
              <Th>{t('f.owner')}</Th>
              <Th>{t('f.inherent')}</Th>
              <Th>{t('f.treatment')}</Th>
              <Th>{t('f.controls')}</Th>
              <Th>{t('f.residual')}</Th>
              <Th>{t('f.issues')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {risks.map((r) => (
              <tr key={r.id}>
                <Td className="font-mono text-xs">{r.code}</Td>
                <Td className="font-medium">
                  {r.name}
                  <span className="block text-xs text-muted">
                    {r.assets.map((a) => a.asset.code).join(', ')}
                  </span>
                </Td>
                <Td>{r.owner ? `${r.owner.firstName} ${r.owner.lastName}` : '—'}</Td>
                <Td>{score(r.inherentScore, r.inherentLevel)}</Td>
                <Td>{r.treatment ? t(`treatment.${r.treatment}`) : '—'}</Td>
                <Td className="text-xs">
                  {r.controls.map((c) => c.requirement.code).join(', ') || '—'}
                </Td>
                <Td>{score(r.residualScore, r.residualLevel)}</Td>
                <Td>
                  {r.gaps.length === 0 ? (
                    <ToneBadge tone="success">{t('complete')}</ToneBadge>
                  ) : (
                    <span className="text-xs text-warning">
                      {r.gaps.map((g) => t(`gaps.${g}`)).join(', ')}
                    </span>
                  )}
                </Td>
                <Td>
                  <div className="flex items-center justify-end gap-1">
                    <ActionSheet
                      label={t('edit')}
                      title={`${t('edit')} · ${r.name}`}
                      variant="secondary"
                      size="sm"
                      icon="none"
                    >
                      <EntityForm
                        fields={fields}
                        url={`/api/v1/risks/${r.id}`}
                        method="PATCH"
                        submitLabel={t('save')}
                        resetOnSuccess={false}
                        disabledReason={write}
                        initial={{
                          name: r.name,
                          ownerPersonId: r.ownerPersonId ?? '',
                          assetTypes: r.assetTypes,
                          assetIds: r.assets.map((a) => a.asset.id),
                          inherentImpact: r.inherentImpact?.toString() ?? '',
                          inherentProbability: r.inherentProbability?.toString() ?? '',
                          treatment: r.treatment ?? '',
                          controlCodes: r.controls
                            .map((c) => c.requirement.code.replace(/^A\./, ''))
                            .join(', '),
                          treatmentResponsibleId: r.treatmentResponsibleId ?? '',
                          treatmentDueDate: r.treatmentDueDate?.toISOString().slice(0, 10) ?? '',
                          residualImpact: r.residualImpact?.toString() ?? '',
                          residualProbability: r.residualProbability?.toString() ?? '',
                          description: r.description ?? '',
                          treatmentPlan: r.treatmentPlan ?? '',
                        }}
                      />
                    </ActionSheet>
                    <RowMenu
                      label={`${tc('moreActions')}: ${r.name}`}
                      disabledReason={write}
                      items={[
                        {
                          label: t('delete'),
                          url: `/api/v1/risks/${r.id}`,
                          method: 'DELETE',
                          confirm: t('confirmDelete'),
                          destructive: true,
                        },
                      ]}
                    />
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Disclosure
        summary={t('suggestedRisks', { count: suggestions.filter((x) => !x.adopted).length })}
      >
        <p className="mb-3 text-sm text-muted">{t('suggestedRisksHint')}</p>
        <ul className="divide-y divide-border">
          {suggestions.map((sg) => (
            <li key={sg.key} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{sg.name}</p>
                <p className="text-sm text-muted">{sg.description}</p>
                <p className="text-xs text-muted">
                  {t(`assetType.${sg.assetType}`)} · {sg.controls.join(', ')}
                </p>
              </div>
              {sg.adopted ? (
                <ToneBadge tone="success">{t('adopted')}</ToneBadge>
              ) : (
                <RowAction
                  url="/api/v1/risks/suggestions"
                  label={t('adopt')}
                  body={{ key: sg.key }}
                  disabledReason={write}
                />
              )}
            </li>
          ))}
        </ul>
      </Disclosure>
    </ModulePage>
  );
}
