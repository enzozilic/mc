import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { can, DomainError, formatDateTime, getTrainingCampaign } from '@atalaya/core';
import { Table, Td, Th } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { RowAction } from '@/components/registers/client';
import { ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

const TONE = {
  pending: 'neutral',
  sent: 'primary',
  started: 'primary',
  passed: 'success',
  failed: 'danger',
} as const;

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="trainings" />;
  const c = await getTrainingCampaign(ctx, id).catch((e) => {
    if (e instanceof DomainError && e.code === 'not_found') notFound();
    throw e;
  });
  const [t, reason] = await Promise.all([getTranslations('ops.trainings'), reasonResolver(ctx)]);
  const write = reason('sgsi:write');
  return (
    <ModulePage moduleKey="trainings">
      <Link href="/trainings" className="text-sm text-primary hover:underline">
        ← {t('back')}
      </Link>
      <h2 className="text-xl font-semibold">
        {c.name} <span className="text-sm font-normal text-muted">· {c.training.title}</span>
      </h2>
      <Table>
        <thead>
          <tr>
            <Th>{t('person')}</Th>
            <Th>{t('status')}</Th>
            <Th>{t('score')}</Th>
            <Th>{t('completedAt')}</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {c.assignments.map((a) => (
            <tr key={a.id}>
              <Td>
                {a.person.firstName} {a.person.lastName}
                <span className="block text-xs text-muted">{a.person.email}</span>
              </Td>
              <Td>
                <ToneBadge tone={TONE[a.status]}>{t(`statusLabel.${a.status}`)}</ToneBadge>
              </Td>
              <Td>{a.score !== null ? `${a.score} %` : '—'}</Td>
              <Td>{formatDateTime(a.completedAt, ctx.organization.timezone)}</Td>
              <Td>
                {a.status !== 'passed' ? (
                  <RowAction
                    url={`/api/v1/training-assignments/${a.id}/resend`}
                    label={t('resend')}
                    disabledReason={write}
                  />
                ) : null}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </ModulePage>
  );
}
