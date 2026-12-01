import { getTranslations } from 'next-intl/server';
import { Globe } from 'lucide-react';
import { can, formatDateTime, listDomains } from '@atalaya/core';
import { Card, EmptyState } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { ResultsTable } from '@/components/monitoring/results';
import { EntityForm, RowAction } from '@/components/registers/client';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

export const metadata = { title: 'Dominios' };

export default async function DomainsPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'monitoring:read')) return <ModulePage moduleKey="domains" />;
  const [{ domains, max }, t, reason] = await Promise.all([
    listDomains(ctx),
    getTranslations('monitoring'),
    reasonResolver(ctx),
  ]);
  const manage = reason('monitoring:manage');
  const tz = ctx.organization.timezone;
  return (
    <ModulePage moduleKey="domains">
      <Card className="space-y-2">
        <p className="text-sm text-muted">{t('domainsUsage', { used: domains.length, max })}</p>
        <EntityForm
          fields={[{ name: 'hostname', label: t('hostname'), type: 'text', required: true }]}
          url="/api/v1/monitoring/domains"
          submitLabel={t('addDomain')}
          disabledReason={
            manage ??
            (domains.length >= max ? t('domainsUsage', { used: domains.length, max }) : null)
          }
        />
      </Card>
      {domains.length === 0 ? (
        <EmptyState icon={<Globe />} title={t('noDomains')} />
      ) : (
        domains.map((d) => {
          const s = d.lastSummary as { pass?: number; fail?: number; error?: number };
          return (
            <section key={d.id} className="space-y-2" aria-labelledby={`dom-${d.id}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id={`dom-${d.id}`} className="text-lg font-semibold">
                    {d.hostname}
                  </h2>
                  <p className="text-xs text-muted">
                    {d.lastScanAt
                      ? `${t('lastScan')}: ${formatDateTime(d.lastScanAt, tz)} · ${t('summary', { pass: s.pass ?? 0, fail: s.fail ?? 0, error: s.error ?? 0 })}`
                      : t('neverScanned')}
                  </p>
                </div>
                <div className="flex gap-2">
                  <RowAction
                    url={`/api/v1/monitoring/domains/${d.id}/scan`}
                    label={t('scan')}
                    disabledReason={manage}
                  />
                  <RowAction
                    url={`/api/v1/monitoring/domains/${d.id}`}
                    method="DELETE"
                    label={t('remove')}
                    confirm={t('confirmRemove')}
                    variant="danger"
                    disabledReason={manage}
                  />
                </div>
              </div>
              {d.checkResults.length > 0 ? (
                <ResultsTable rows={d.checkResults} timeZone={tz} />
              ) : null}
            </section>
          );
        })
      )}
    </ModulePage>
  );
}
