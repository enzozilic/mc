import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import {
  REVIEW_PERIOD_OPTIONS,
  can,
  check,
  DomainError,
  formatDate,
  formatDateTime,
  getDocument,
  listMembers,
} from '@atalaya/core';
import { Card, Table, Td, Th } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { DOC_TONE, ToneBadge } from '@/components/sgsi/badges';
import { PostButton, UploadForm } from '@/components/sgsi/client';
import { PatchSelect } from '@/components/registers/client';
import { ExpiryCell } from '@/components/sgsi/expiry';
import { CommentsSection } from '@/components/sgsi/comments-section';
import { getPageContext } from '@/lib/context';

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="documents" />;
  const doc = await getDocument(ctx, id).catch((e) => {
    if (e instanceof DomainError && e.code === 'not_found') notFound();
    throw e;
  });
  const [t, td, tr, trules] = await Promise.all([
    getTranslations('sgsi.ui'),
    getTranslations('sgsi.docStatus'),
    getTranslations('roles'),
    getTranslations('rules'),
  ]);
  const tz = ctx.organization.timezone;
  const reasonFor = (perm: Parameters<typeof check>[1]) => {
    const c = check(ctx.membership.role, perm);
    return c.allowed
      ? null
      : trules('requiresRoles', { roles: c.requiredRoles.map((r) => tr(r)).join(', ') });
  };
  const members = can(ctx.membership.role, 'members:read')
    ? (await listMembers(ctx)).members.filter((m) => m.status === 'active')
    : [];
  const current = doc.versions.find((v) => v.id === doc.currentVersionId);
  return (
    <ModulePage moduleKey="documents" trail={[{ label: doc.name }]}>
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">{doc.name}</h2>
            {doc.description ? <p className="text-sm text-muted">{doc.description}</p> : null}
            {doc.orgActivity ? (
              <p className="text-xs text-muted">
                {t('activity')}:{' '}
                <Link
                  href={`/implementation/${doc.orgActivity.id}`}
                  className="text-primary hover:underline"
                >
                  {doc.orgActivity.activityTemplate.title}
                </Link>
              </p>
            ) : null}
          </div>
          <ToneBadge tone={DOC_TONE[doc.status]!}>{td(doc.status)}</ToneBadge>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">{t('owner')}:</span>
          <PatchSelect
            url={`/api/v1/documents/${doc.id}/owner`}
            field="ownerMembershipId"
            value={doc.ownerMembershipId}
            label={t('owner')}
            emptyLabel={t('noOwner')}
            disabledReason={reasonFor('sgsi:write')}
            options={members.map((m) => ({ value: m.id, label: m.user.name ?? m.user.email }))}
          />
          <span className="ml-3 text-muted">{t('reviewPeriod')}:</span>
          <PatchSelect
            url={`/api/v1/documents/${doc.id}/review-period`}
            field="reviewPeriodMonths"
            value={String(doc.reviewPeriodMonths)}
            label={t('reviewPeriod')}
            disabledReason={reasonFor('sgsi:write')}
            options={[...new Set([...REVIEW_PERIOD_OPTIONS, doc.reviewPeriodMonths])]
              .sort((a, b) => a - b)
              .map((m) => ({ value: String(m), label: t('reviewEvery', { months: m }) }))}
          />
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-muted">{t('version')}</dt>
            <dd>{current?.versionLabel ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-muted">{t('approvedAt')}</dt>
            <dd>{formatDate(doc.approvedAt, tz)}</dd>
          </div>
          <div>
            <dt className="text-muted">{t('expires')}</dt>
            <dd>
              <ExpiryCell
                expiresAt={doc.expiresAt}
                approvedAt={doc.approvedAt}
                reviewPeriodMonths={doc.reviewPeriodMonths}
                tz={tz}
              />
            </dd>
          </div>
          <div>
            <dt className="text-muted">{t('requirements')}</dt>
            <dd className="text-xs">
              {[...new Set(doc.requirements.map((r) => r.requirement.code))].join(', ') || '—'}
            </dd>
          </div>
        </dl>
        <div className="flex flex-wrap items-start gap-3">
          {doc.approvedAt ? (
            <PostButton
              url={`/api/v1/documents/${doc.id}/maintain`}
              label={t('maintain')}
              disabledReason={reasonFor('sgsi:write')}
            />
          ) : null}
          {current && !current.approvedAt ? (
            <PostButton
              url={`/api/v1/documents/${doc.id}/approve`}
              label={t('approve')}
              variant="primary"
              disabledReason={reasonFor('activities:approve')}
            />
          ) : null}
        </div>
        <p className="text-xs text-muted">{t('maintainHelp')}</p>
        <UploadForm
          url={`/api/v1/documents/${doc.id}/versions`}
          label={t('newVersion')}
          disabledReason={reasonFor('sgsi:write')}
        />
      </Card>
      <Card className="space-y-3">
        <h3 className="font-semibold">{t('versions')}</h3>
        <Table>
          <thead>
            <tr>
              <Th>{t('version')}</Th>
              <Th>{t('document')}</Th>
              <Th>{t('approvedAt')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {doc.versions.map((v) => (
              <tr key={v.id}>
                <Td>{v.versionLabel}</Td>
                <Td>{v.file.fileName}</Td>
                <Td>{v.approvedAt ? formatDateTime(v.approvedAt, tz) : td('draft')}</Td>
                <Td>
                  <a
                    href={`/api/v1/documents/${doc.id}/file?version=${v.id}`}
                    className="text-primary hover:underline"
                  >
                    {t('download')}
                  </a>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      {doc.reviews.length > 0 ? (
        <Card className="space-y-2">
          <h3 className="font-semibold">{t('reviews')}</h3>
          <ul className="space-y-1 text-sm">
            {doc.reviews.map((r) => (
              <li key={r.id}>
                {formatDateTime(r.createdAt, tz)} → {t('expires')} {formatDate(r.newExpiresAt, tz)}
                {r.note ? <span className="text-muted"> · {r.note}</span> : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <CommentsSection
        ctx={ctx}
        entityType="Document"
        entityId={doc.id}
        disabledReason={reasonFor('comments:create')}
      />
    </ModulePage>
  );
}
