import { getTranslations } from 'next-intl/server';
import { can, getPlanOverview } from '@atalaya/core';
import { Card, Table, Td, Th } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { RowAction } from '@/components/registers/client';
import { ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

export const metadata = { title: 'Plan' };

export default async function PlanPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'organization:read')) return <ModulePage moduleKey="plan" />;
  const [p, t, tcc, reason] = await Promise.all([
    getPlanOverview(ctx),
    getTranslations('workspace.plan'),
    getTranslations('workspace.cc'),
    reasonResolver(ctx),
  ]);
  const read = reason('organization:read');
  return (
    <ModulePage moduleKey="plan">
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <p className="text-sm text-muted">{t('current')}</p>
          <p className="text-2xl font-semibold">{p.plan?.name ?? t('none')}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted">{t('domains')}</p>
          <p className="text-2xl font-semibold">{t('usage', p.limits.domains)}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted">{t('integrations')}</p>
          <p className="text-2xl font-semibold">{t('usage', p.limits.integrations)}</p>
        </Card>
      </div>
      <Card className="space-y-3">
        <h2 className="font-semibold">{t('frameworks')}</h2>
        <Table>
          <thead>
            <tr>
              <Th>{t('frameworks')}</Th>
              <Th>{t('status')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {p.frameworks.map((f) => (
              <tr key={f.key}>
                <Td>
                  {f.name}
                  <span className="block text-xs text-muted">{f.versions.join(' · ')}</span>
                </Td>
                <Td>
                  <ToneBadge tone={f.status === 'locked' ? 'neutral' : 'success'}>
                    {tcc(f.status as 'locked')}
                  </ToneBadge>
                </Td>
                <Td>
                  {f.status === 'locked' ? (
                    f.requested ? (
                      <span className="text-sm text-muted">{t('requested')}</span>
                    ) : (
                      <RowAction
                        url="/api/v1/leads"
                        body={{ frameworkId: f.id }}
                        label={t('contact')}
                        variant="primary"
                        disabledReason={read}
                      />
                    )
                  ) : null}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </ModulePage>
  );
}
