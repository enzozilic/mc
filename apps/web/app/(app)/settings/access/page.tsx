import { getTranslations } from 'next-intl/server';
import { ACCESS_SYSTEM_TYPES, can, listAssets } from '@atalaya/core';
import { Card, Table, Td, Th } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { RowAction } from '@/components/registers/client';
import { ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

export const metadata = { title: 'Configuración de accesos' };

export default async function AccessSettingsPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="accessSettings" />;
  const [assets, t, reason] = await Promise.all([
    listAssets(ctx),
    getTranslations('registers'),
    reasonResolver(ctx),
  ]);
  const write = reason('sgsi:write');
  const apps = assets.filter((a) => (ACCESS_SYSTEM_TYPES as readonly string[]).includes(a.type));
  return (
    <ModulePage moduleKey="accessSettings">
      <Card className="space-y-3">
        <h2 className="font-semibold">{t('accessSystems')}</h2>
        {apps.length === 0 ? (
          <p className="text-sm text-muted">{t('noApplications')}</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{t('f.code')}</Th>
                <Th>{t('f.name')}</Th>
                <Th>{t('f.type')}</Th>
                <Th>{t('f.inAccessMatrix')}</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {apps.map((a) => (
                <tr key={a.id}>
                  <Td className="font-mono text-xs">{a.code}</Td>
                  <Td>{a.name}</Td>
                  <Td>{t(`assetType.${a.type}`)}</Td>
                  <Td>{a.inAccessMatrix ? <ToneBadge tone="success">✓</ToneBadge> : '—'}</Td>
                  <Td>
                    <RowAction
                      url={`/api/v1/assets/${a.id}`}
                      method="PATCH"
                      body={{ inAccessMatrix: !a.inAccessMatrix }}
                      label={a.inAccessMatrix ? t('exclude') : t('include')}
                      disabledReason={write}
                    />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </ModulePage>
  );
}
