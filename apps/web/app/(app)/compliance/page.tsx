import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { can, check, getComplianceOverview } from '@atalaya/core';
import { Card, Table, Td, Th } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { CONTROL_TONE, ProgressBar, ToneBadge } from '@/components/sgsi/badges';
import { ApplicabilityToggle, PostButton } from '@/components/sgsi/client';
import { getPageContext } from '@/lib/context';

export const metadata = { title: 'Cumplimiento' };

export default async function CompliancePage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="compliance" />;
  const [ov, t, tc, tr, trules] = await Promise.all([
    getComplianceOverview(ctx),
    getTranslations('sgsi.ui'),
    getTranslations('sgsi.compliance'),
    getTranslations('roles'),
    getTranslations('rules'),
  ]);
  const c = check(ctx.membership.role, 'sgsi:write');
  const writeReason = c.allowed
    ? null
    : trules('requiresRoles', { roles: c.requiredRoles.map((r) => tr(r)).join(', ') });

  const groups = [
    { key: 'clauses', title: t('clauses'), score: ov.clausesScore, items: ov.sections },
    { key: 'controls', title: t('controls'), score: ov.controlsScore, items: ov.themes },
  ];
  return (
    <ModulePage
      moduleKey="compliance"
      actions={
        <div className="flex items-center gap-3">
          <a
            href="/api/v1/compliance/soa"
            className="text-sm text-primary underline underline-offset-4"
          >
            {t('downloadSoa')}
          </a>
          <PostButton
            url="/api/v1/compliance/recompute"
            label={t('recompute')}
            disabledReason={writeReason}
          />
        </div>
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        {groups.map((g) => (
          <Card key={g.key} className="space-y-2">
            <p className="text-sm text-muted">{g.title}</p>
            <p className="text-3xl font-semibold">{g.score.percent} %</p>
            <ProgressBar percent={g.score.percent} label={g.title} />
            <p className="text-xs text-muted">
              {tc('compliant')} {g.score.compliant} · {tc('partial')} {g.score.partial} ·{' '}
              {tc('non_compliant')} {g.score.nonCompliant} · {tc('not_applicable')}{' '}
              {g.score.notApplicable}
            </p>
          </Card>
        ))}
      </div>
      {groups.map((g) =>
        g.items.map((section) => (
          <section key={section.id} className="space-y-2" aria-labelledby={`sec-${section.id}`}>
            <div className="flex items-baseline justify-between gap-4">
              <h2 id={`sec-${section.id}`} className="text-lg font-semibold">
                {section.code} {section.title}
              </h2>
              <span className="text-sm text-muted">{section.score.percent} %</span>
            </div>
            <Table>
              <thead>
                <tr>
                  <Th className="w-24">{t('code')}</Th>
                  <Th>{t('title')}</Th>
                  <Th className="w-32">{t('status')}</Th>
                  <Th className="w-32" />
                  {g.key === 'controls' ? <Th className="w-40" /> : null}
                </tr>
              </thead>
              <tbody>
                {section.items.map((item) => (
                  <tr key={item.id}>
                    <Td className="font-mono text-xs">
                      <Link
                        href={`/compliance/controls/${item.id}`}
                        className="text-primary hover:underline"
                      >
                        {item.code}
                      </Link>
                    </Td>
                    <Td>
                      {item.title}
                      {!item.applicable && item.justification ? (
                        <span className="block text-xs text-muted">{item.justification}</span>
                      ) : null}
                    </Td>
                    <Td>
                      <ToneBadge tone={CONTROL_TONE[item.status]!}>{tc(item.status)}</ToneBadge>
                    </Td>
                    <Td className="text-xs text-muted">
                      {item.evidencesTotal > 0
                        ? t('evidences', { met: item.evidencesMet, total: item.evidencesTotal })
                        : ''}
                    </Td>
                    {g.key === 'controls' ? (
                      <Td>
                        <ApplicabilityToggle
                          requirementId={item.id}
                          applicable={item.applicable}
                          disabledReason={writeReason}
                        />
                      </Td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </Table>
          </section>
        )),
      )}
    </ModulePage>
  );
}
