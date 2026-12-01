import { getTranslations } from 'next-intl/server';
import { can, formatDateOnly, getAuditView } from '@atalaya/core';
import { Card } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { CONTROL_TONE, ToneBadge } from '@/components/sgsi/badges';
import { PostDownloadButton } from '@/components/trust/client';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';
import Link from 'next/link';

export const metadata = { title: 'Auditoría' };

const EV_TONE = {
  valid: 'success',
  expiring: 'warning',
  invalid: 'danger',
  missing: 'neutral',
} as const;

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'audit:read')) return <ModulePage moduleKey="audit" />;
  const { show } = await searchParams;
  const [view, t, tc, reason] = await Promise.all([
    getAuditView(ctx),
    getTranslations('auditView'),
    getTranslations('sgsi.compliance'),
    reasonResolver(ctx),
  ]);
  const onlyGaps = show === 'gaps';
  const rows = onlyGaps
    ? view.filter((r) => r.status !== 'compliant' && r.status !== 'not_applicable')
    : view;
  return (
    <ModulePage
      moduleKey="audit"
      actions={
        <PostDownloadButton
          url="/api/v1/audit/export"
          label={t('export')}
          pendingLabel={t('exporting')}
          disabledReason={reason('audit:export')}
        />
      }
    >
      <p className="text-sm text-muted">{t('intro')}</p>
      <nav className="flex gap-2 text-sm" aria-label={t('filter')}>
        <Link
          href="/audit"
          aria-current={!onlyGaps ? 'page' : undefined}
          className={!onlyGaps ? 'font-medium text-primary' : 'text-muted hover:underline'}
        >
          {t('all')}
        </Link>
        <Link
          href="/audit?show=gaps"
          aria-current={onlyGaps ? 'page' : undefined}
          className={onlyGaps ? 'font-medium text-primary' : 'text-muted hover:underline'}
        >
          {t('gaps')}
        </Link>
      </nav>
      <div className="space-y-3">
        {rows.map((r) => (
          <Card key={r.id} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-medium">
                <Link
                  href={`/compliance/controls/${r.id}`}
                  className="font-mono text-xs text-primary hover:underline"
                >
                  {r.code}
                </Link>{' '}
                {r.title}
              </h2>
              <ToneBadge tone={CONTROL_TONE[r.status]!}>{tc(r.status as 'compliant')}</ToneBadge>
            </div>
            {r.justification ? (
              <p className="text-xs text-muted">
                {t('excluded')}: {r.justification}
              </p>
            ) : null}
            {r.uploads.length > 0 ? (
              <ul className="space-y-1 text-sm">
                {r.uploads.map((u) => (
                  <li
                    key={u.id}
                    className="flex flex-wrap items-start justify-between gap-2 border-t border-border pt-1"
                  >
                    <span>
                      {u.title}{' '}
                      <span className="text-xs text-muted">
                        · {u.files.length} {u.files.length === 1 ? 'archivo' : 'archivos'}
                      </span>
                    </span>
                    <ToneBadge tone={u.status === 'approved' ? 'success' : 'neutral'}>
                      {u.status === 'approved' ? 'Aprobada' : 'Borrador'}
                    </ToneBadge>
                  </li>
                ))}
              </ul>
            ) : null}
            {r.evidences.length > 0 ? (
              <ul className="space-y-1 text-sm">
                {r.evidences.map((e) => (
                  <li
                    key={e.id}
                    className="flex flex-wrap items-start justify-between gap-2 border-t border-border pt-1"
                  >
                    <span className="max-w-3xl">
                      <span className="font-mono text-xs text-muted">{e.code}</span> {e.title}{' '}
                      <span className="text-xs text-muted">
                        · {t(`sourceType.${e.sourceType}`)}
                        {e.derivada ? ` · ${t('derived')}` : ''}
                      </span>
                      <span className="block text-xs text-muted">
                        {[
                          ...e.documents.map(
                            (d) =>
                              `${d.name} v${d.currentVersion?.versionLabel ?? '?'}${d.expiresAt ? ` (${formatDateOnly(d.expiresAt)})` : ''}`,
                          ),
                          ...e.checks.map(
                            (c) => `${c.targetRef.replace(/^[a-z_]+:/, '')}: ${c.status}`,
                          ),
                        ].join(' · ') || t('none')}
                      </span>
                    </span>
                    <ToneBadge tone={EV_TONE[e.status]}>{t(`evStatus.${e.status}`)}</ToneBadge>
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
        ))}
      </div>
    </ModulePage>
  );
}
