import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import {
  can,
  formatDate,
  formatDateTime,
  getTrustEditor,
  listTrustAccessRequests,
} from '@atalaya/core';
import { buttonVariants, Card, Table, Td, Th } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { Disclosure, EntityForm, RowAction } from '@/components/registers/client';
import { ToneBadge } from '@/components/sgsi/badges';
import { ShareLinkForm, VisibilitySelect } from '@/components/trust/client';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

export const metadata = { title: 'Reporte' };

const isPast = (d: Date | null) => d !== null && d.getTime() <= Date.now();

export default async function TrustReportPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'trustReport:read')) return <ModulePage moduleKey="trustReport" />;
  const [ed, t, reason, requests] = await Promise.all([
    getTrustEditor(ctx),
    getTranslations('trust'),
    reasonResolver(ctx),
    can(ctx.membership.role, 'trustReport:share') ? listTrustAccessRequests(ctx) : [],
  ]);
  const edit = reason('trustReport:edit');
  const share = reason('trustReport:share');
  const tz = ctx.organization.timezone;
  const published = ed.report.status === 'published';
  return (
    <ModulePage
      moduleKey="trustReport"
      actions={
        <div className="flex items-center gap-2">
          <ToneBadge tone={published ? 'success' : 'neutral'}>
            {t(`status.${ed.report.status}`)}
          </ToneBadge>
          {published ? (
            <Link
              href={`/trust/${ed.report.slug}`}
              target="_blank"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              {t('viewPublic')}
            </Link>
          ) : null}
          <RowAction
            url="/api/v1/trust/publish"
            method="PATCH"
            body={{ published: !published }}
            label={published ? t('unpublish') : t('publish')}
            variant={published ? 'outline' : 'primary'}
            disabledReason={edit}
          />
        </div>
      }
    >
      <Card className="space-y-3">
        <h2 className="font-semibold">{t('profile')}</h2>
        <EntityForm
          fields={[
            { name: 'name', label: t('name'), type: 'text', required: true },
            { name: 'website', label: t('website'), type: 'url' },
            { name: 'contactEmail', label: t('contactEmail'), type: 'email' },
            { name: 'description', label: t('description'), type: 'textarea' },
            { name: 'ndaText', label: t('ndaText'), type: 'textarea' },
          ]}
          url="/api/v1/trust/profile"
          method="PATCH"
          submitLabel={t('save')}
          resetOnSuccess={false}
          initial={{
            name: ed.profile.name ?? ctx.organization.name,
            website: ed.profile.website ?? '',
            contactEmail: ed.profile.contactEmail ?? '',
            description: ed.profile.description ?? '',
            ndaText: (ed.profile as { ndaText?: string }).ndaText ?? '',
          }}
          disabledReason={edit}
        />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="font-semibold">{t('frameworks')}</h2>
          <ul className="space-y-2 text-sm">
            {ed.frameworks.map((f) => (
              <li key={f.orgFrameworkId} className="flex items-center justify-between gap-2">
                <span>
                  {f.name}
                  {f.variant ? ` · ${f.variant}` : ''}
                  {f.included ? <ToneBadge tone="success">{` ${t('shown')}`}</ToneBadge> : null}
                </span>
                <RowAction
                  url="/api/v1/trust/frameworks"
                  method="PATCH"
                  body={{ orgFrameworkId: f.orgFrameworkId, included: !f.included }}
                  label={f.included ? t('exclude') : t('include')}
                  disabledReason={edit}
                />
              </li>
            ))}
          </ul>
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">{t('documents')}</h2>
          <p className="text-xs text-muted">{t('visibilityHelp')}</p>
          {ed.documents.length === 0 ? (
            <p className="text-sm text-muted">{t('noApproved')}</p>
          ) : null}
          <ul className="space-y-2 text-sm">
            {ed.documents.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2">
                <span>{d.name}</span>
                <VisibilitySelect
                  documentId={d.id}
                  value={d.visibility ?? 'private'}
                  label={d.name}
                  disabledReason={edit}
                />
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="font-semibold">{t('measures')}</h2>
          {ed.categories.map((c) => (
            <div key={c.id} className="space-y-1">
              <h3 className="text-sm font-medium">{c.name}</h3>
              <ul className="space-y-1 text-sm">
                {c.items.map((i) => (
                  <li key={i.id} className="flex items-start justify-between gap-2">
                    <span>
                      {i.title}
                      {i.body ? <span className="block text-xs text-muted">{i.body}</span> : null}
                    </span>
                    <RowAction
                      url={`/api/v1/trust/items/${i.id}`}
                      method="DELETE"
                      label={t('remove')}
                      disabledReason={edit}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <Disclosure summary={t('add')}>
            <EntityForm
              fields={[
                { name: 'category', label: t('category'), type: 'text', required: true },
                { name: 'title', label: t('title'), type: 'text', required: true },
                { name: 'body', label: t('body'), type: 'textarea' },
              ]}
              url="/api/v1/trust/items"
              submitLabel={t('add')}
              disabledReason={edit}
            />
          </Disclosure>
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">{t('faqs')}</h2>
          <ul className="space-y-2 text-sm">
            {ed.faqs.map((f) => (
              <li key={f.id} className="flex items-start justify-between gap-2">
                <span>
                  <span className="font-medium">{f.question}</span>
                  <span className="block text-xs text-muted">{f.answer}</span>
                </span>
                <RowAction
                  url={`/api/v1/trust/faqs/${f.id}`}
                  method="DELETE"
                  label={t('remove')}
                  disabledReason={edit}
                />
              </li>
            ))}
          </ul>
          <Disclosure summary={t('add')}>
            <EntityForm
              fields={[
                { name: 'question', label: t('question'), type: 'text', required: true },
                { name: 'answer', label: t('answer'), type: 'textarea', required: true },
              ]}
              url="/api/v1/trust/faqs"
              submitLabel={t('add')}
              disabledReason={edit}
            />
          </Disclosure>
        </Card>
      </div>

      {can(ctx.membership.role, 'trustReport:share') ? (
        <Card className="space-y-3">
          <h2 className="font-semibold">
            {t('requests', { count: requests.filter((r) => r.status === 'pending').length })}
          </h2>
          {requests.length === 0 ? <p className="text-sm text-muted">{t('noRequests')}</p> : null}
          <ul className="divide-y divide-border">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0 text-sm">
                  <p className="font-medium">
                    {r.name} · {r.company}
                  </p>
                  <p className="text-muted">
                    {r.email} · {formatDateTime(r.createdAt, tz)} ·{' '}
                    {t('ndaAccepted', { version: r.ndaVersion })}
                  </p>
                  {r.reason ? <p className="whitespace-pre-wrap">{r.reason}</p> : null}
                </div>
                {r.status === 'pending' ? (
                  <div className="flex gap-2">
                    <RowAction
                      url={`/api/v1/trust/requests/${r.id}`}
                      method="PATCH"
                      body={{ decision: 'approve', expiresIn: '7d' }}
                      label={t('approve7d')}
                      variant="primary"
                      disabledReason={share}
                    />
                    <RowAction
                      url={`/api/v1/trust/requests/${r.id}`}
                      method="PATCH"
                      body={{ decision: 'reject' }}
                      label={t('reject')}
                      disabledReason={share}
                    />
                  </div>
                ) : (
                  <ToneBadge tone={r.status === 'approved' ? 'success' : 'neutral'}>
                    {t(`requestStatus.${r.status}`)}
                  </ToneBadge>
                )}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card className="space-y-3">
        <h2 className="font-semibold">{t('links')}</h2>
        <ShareLinkForm disabledReason={share} />
        {ed.links.length > 0 ? (
          <Table>
            <thead>
              <tr>
                <Th>{t('linkName')}</Th>
                <Th>{t('expires')}</Th>
                <Th>{t('views', { count: '' }).trim()}</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {ed.links.map((l) => {
                const expired = isPast(l.expiresAt);
                return (
                  <tr key={l.id}>
                    <Td>
                      {l.name}
                      {l.recipients.length > 0 ? (
                        <span className="block text-xs text-muted">{l.recipients.join(', ')}</span>
                      ) : null}
                    </Td>
                    <Td>{l.expiresAt ? formatDate(l.expiresAt, tz) : t('never')}</Td>
                    <Td>{t('views', { count: l.viewCount })}</Td>
                    <Td>
                      {l.revokedAt ? (
                        <ToneBadge tone="neutral">{t('revoked')}</ToneBadge>
                      ) : expired ? (
                        <ToneBadge tone="neutral">{t('expired')}</ToneBadge>
                      ) : (
                        <RowAction
                          url={`/api/v1/trust/links/${l.id}`}
                          method="DELETE"
                          label={t('revoke')}
                          variant="danger"
                          disabledReason={share}
                        />
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : null}
      </Card>
    </ModulePage>
  );
}
