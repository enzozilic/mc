import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { can, DomainError, formatDateOnly, getAccessReview } from '@atalaya/core';
import { Table, Td, Th } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { PromptAction, RowAction } from '@/components/registers/client';
import { ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

export default async function AccessReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="access" />;
  const c = await getAccessReview(ctx, id).catch((e) => {
    if (e instanceof DomainError && e.code === 'not_found') notFound();
    throw e;
  });
  const [t, reason] = await Promise.all([getTranslations('registers'), reasonResolver(ctx)]);
  const write = reason('sgsi:write');
  const open = c.status === 'open';
  const pending = c.items.filter((i) => i.decision === 'pending').length;
  return (
    <ModulePage moduleKey="access">
      <Link href="/access" className="text-sm text-primary hover:underline">
        ← {t('back')}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">
          {c.name}{' '}
          <ToneBadge tone={open ? 'primary' : 'success'}>
            {t(`campaignStatus.${c.status}`)}
          </ToneBadge>
        </h2>
        {open ? (
          <RowAction
            url={`/api/v1/access-reviews/${c.id}/close`}
            label={t('close')}
            variant="primary"
            disabledReason={write ?? (pending > 0 ? t('errors.campaign_has_pending_items') : null)}
          />
        ) : null}
      </div>
      <p className="text-sm text-muted">
        {formatDateOnly(c.startsAt)} → {formatDateOnly(c.dueAt)} · {t('f.pending')}: {pending}
      </p>
      <Table>
        <thead>
          <tr>
            <Th>{t('f.person')}</Th>
            <Th>{t('f.system')}</Th>
            <Th>{t('f.role')}</Th>
            <Th>{t('f.reviewer')}</Th>
            <Th>{t('f.decision')}</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {c.items.map((i) => (
            <tr key={i.id}>
              <Td>
                {i.accessGrant.person.firstName} {i.accessGrant.person.lastName}
                {i.accessGrant.person.status === 'inactive' ? (
                  <span className="block text-xs text-danger">{t('personStatus.inactive')}</span>
                ) : null}
              </Td>
              <Td>{i.accessGrant.system.name}</Td>
              <Td>{i.accessGrant.role}</Td>
              <Td>{i.reviewer ? `${i.reviewer.firstName} ${i.reviewer.lastName}` : '—'}</Td>
              <Td>
                <ToneBadge
                  tone={
                    i.decision === 'pending'
                      ? 'warning'
                      : i.decision === 'confirm'
                        ? 'success'
                        : 'danger'
                  }
                >
                  {t(`decision.${i.decision}`)}
                </ToneBadge>
              </Td>
              <Td className="space-x-2">
                {open && i.decision === 'pending' ? (
                  <>
                    <RowAction
                      url={`/api/v1/access-reviews/items/${i.id}`}
                      label={t('confirm')}
                      body={{ decision: 'confirm' }}
                      disabledReason={write}
                    />
                    <PromptAction
                      url={`/api/v1/access-reviews/items/${i.id}`}
                      body={{ decision: 'revoke' }}
                      label={t('revoke')}
                      field="revocationEvidenceUrl"
                      inputType="url"
                      disabledReason={write}
                    />
                  </>
                ) : null}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </ModulePage>
  );
}
