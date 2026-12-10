import { getTranslations } from 'next-intl/server';
import { Boxes } from 'lucide-react';
import {
  ASSET_TYPES,
  can,
  CLASSIFICATIONS,
  CRITICALITIES,
  formatDate,
  getRegisterSettings,
  listAssets,
  listMatrixSnapshots,
  listStaff,
} from '@atalaya/core';
import { EmptyState, Table, Td, Th } from '@atalaya/ui';
import { AssetTypeGuide } from '@/components/registers/asset-type-guide';
import { ModulePage } from '@/components/module-page';
import {
  EntityForm,
  MatrixVersions,
  type FieldSpec,
  ActionSheet,
  RowMenu,
} from '@/components/registers/client';
import { ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

export const metadata = { title: 'Activos' };

export default async function AssetsPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="assets" />;
  const [assets, [people], settings, snapshots, t, reason] = await Promise.all([
    listAssets(ctx),
    listStaff(ctx),
    getRegisterSettings(ctx),
    listMatrixSnapshots(ctx, 'assets'),
    getTranslations('registers'),
    reasonResolver(ctx),
  ]);
  const tc = await getTranslations('common');
  const write = reason('sgsi:write');
  const opts = (values: readonly string[], ns: string) =>
    values.map((v) => ({ value: v, label: t(`${ns}.${v}` as 'f.name') }));
  const fields: FieldSpec[] = [
    { name: 'name', label: t('f.name'), type: 'text', required: true },
    {
      name: 'type',
      label: t('f.type'),
      type: 'select',
      required: true,
      options: opts(
        ASSET_TYPES.filter((a) => settings.assetTypes.includes(a)),
        'assetType',
      ),
    },
    {
      name: 'classification',
      label: t('f.classification'),
      type: 'select',
      options: opts(CLASSIFICATIONS, 'classification'),
    },
    {
      name: 'criticality',
      label: t('f.criticality'),
      type: 'select',
      options: opts(CRITICALITIES, 'criticality'),
    },
    {
      name: 'ownerPersonId',
      label: t('f.owner'),
      type: 'select',
      options: people
        .filter((p) => p.status === 'active')
        .map((p) => ({ value: p.id, label: `${p.firstName} ${p.lastName}` })),
    },
    { name: 'description', label: t('f.description'), type: 'textarea' },
  ];
  return (
    <ModulePage
      moduleKey="assets"
      actions={
        <>
          <ActionSheet label={t('versions')} variant="secondary" icon="none">
            <MatrixVersions
              matrix="assets"
              disabledReason={write}
              versions={snapshots.map((s) => ({
                version: s.version,
                label: `${t('version', { version: s.version })} · ${formatDate(s.createdAt, ctx.organization.timezone)}${s.note ? ` · ${s.note}` : ''}`,
              }))}
            />
          </ActionSheet>
          <ActionSheet label={t('newAsset')}>
            <EntityForm
              fields={fields}
              url="/api/v1/assets"
              submitLabel={t('newAsset')}
              disabledReason={write}
            />
            <AssetTypeGuide types={ASSET_TYPES.filter((a) => settings.assetTypes.includes(a))} />
          </ActionSheet>
        </>
      }
    >
      {assets.length === 0 ? (
        <EmptyState icon={<Boxes />} title={t('noAssets')} />
      ) : (
        <Table searchLabel={tc('searchTable')} sticky>
          <thead>
            <tr>
              <Th>{t('f.code')}</Th>
              <Th>{t('f.name')}</Th>
              <Th>{t('f.type')}</Th>
              <Th>{t('f.classification')}</Th>
              <Th>{t('f.criticality')}</Th>
              <Th>{t('f.owner')}</Th>
              <Th>{t('f.issues')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {assets.map((a) => (
              <tr key={a.id}>
                <Td className="font-mono text-xs">{a.code}</Td>
                <Td className="font-medium">{a.name}</Td>
                <Td>{t(`assetType.${a.type}`)}</Td>
                <Td>{a.classification ? t(`classification.${a.classification}`) : '—'}</Td>
                <Td>{a.criticality ? t(`criticality.${a.criticality}`) : '—'}</Td>
                <Td>{a.owner ? `${a.owner.firstName} ${a.owner.lastName}` : '—'}</Td>
                <Td>
                  {a.gaps.length === 0 ? (
                    <ToneBadge tone="success">{t('complete')}</ToneBadge>
                  ) : (
                    <span className="text-xs text-warning">
                      {a.gaps.map((g) => t(`gaps.${g}`)).join(', ')}
                    </span>
                  )}
                </Td>
                <Td>
                  <div className="flex items-center justify-end gap-1">
                    <ActionSheet
                      label={t('edit')}
                      title={`${t('edit')} · ${a.name}`}
                      variant="secondary"
                      size="sm"
                      icon="none"
                    >
                      <EntityForm
                        fields={fields}
                        url={`/api/v1/assets/${a.id}`}
                        method="PATCH"
                        submitLabel={t('save')}
                        resetOnSuccess={false}
                        disabledReason={write}
                        initial={{
                          name: a.name,
                          type: a.type,
                          classification: a.classification ?? '',
                          criticality: a.criticality ?? '',
                          ownerPersonId: a.ownerPersonId ?? '',
                          description: a.description ?? '',
                        }}
                      />
                    </ActionSheet>
                    <RowMenu
                      label={`${tc('moreActions')}: ${a.name}`}
                      disabledReason={write}
                      items={[
                        {
                          label: t('delete'),
                          url: `/api/v1/assets/${a.id}`,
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
    </ModulePage>
  );
}
