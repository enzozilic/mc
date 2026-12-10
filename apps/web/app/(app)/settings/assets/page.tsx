import { getTranslations } from 'next-intl/server';
import { ASSET_TYPES, can, getRegisterSettings } from '@atalaya/core';
import { Card } from '@atalaya/ui';
import { AssetTypeGuide } from '@/components/registers/asset-type-guide';
import { ModulePage } from '@/components/module-page';
import { EntityForm } from '@/components/registers/client';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';
import { RiskMatrixForm } from './risk-matrix-form';

export const metadata = { title: 'Configuración de activos' };

export default async function AssetSettingsPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="assetSettings" />;
  const [settings, t, reason] = await Promise.all([
    getRegisterSettings(ctx),
    getTranslations('registers'),
    reasonResolver(ctx),
  ]);
  const manage = reason('settings:manage');
  const cfg = settings.riskMatrixConfig;
  return (
    <ModulePage moduleKey="assetSettings">
      <Card className="space-y-3">
        <h2 className="font-semibold">{t('f.assetTypes')}</h2>
        <EntityForm
          fields={[
            {
              name: 'assetTypes',
              label: t('f.assetTypes'),
              type: 'multiselect',
              options: ASSET_TYPES.map((v) => ({ value: v, label: t(`assetType.${v}`) })),
            },
          ]}
          url="/api/v1/settings/registers"
          method="PATCH"
          submitLabel={t('save')}
          resetOnSuccess={false}
          initial={{ assetTypes: settings.assetTypes }}
          disabledReason={manage}
        />
        <AssetTypeGuide types={ASSET_TYPES} />
      </Card>
      <Card className="space-y-3">
        <h2 className="font-semibold">{t('riskMatrix')}</h2>
        <p className="text-xs text-muted">{t('scaleHelp')}</p>
        <RiskMatrixForm
          size={cfg.size}
          low={cfg.thresholds.low}
          medium={cfg.thresholds.medium}
          high={cfg.thresholds.high}
          disabledReason={manage}
          labels={{
            size: t('f.size'),
            low: t('f.low'),
            medium: t('f.medium'),
            high: t('f.high'),
            save: t('save'),
          }}
        />
      </Card>
    </ModulePage>
  );
}
