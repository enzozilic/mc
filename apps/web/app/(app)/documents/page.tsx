import Link from 'next/link';
import { FileText } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { can, formatDate, listDocuments } from '@atalaya/core';
import { ExpiryCell } from '@/components/sgsi/expiry';
import { EmptyState, Table, Td, Th } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { DOC_TONE, ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';

export const metadata = { title: 'Documentos' };

export default async function DocumentsPage() {
  const ctx = await getPageContext();
  const tc = await getTranslations('common');
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="documents" />;
  const [docs, t, td] = await Promise.all([
    listDocuments(ctx),
    getTranslations('sgsi.ui'),
    getTranslations('sgsi.docStatus'),
  ]);
  const tz = ctx.organization.timezone;
  return (
    <ModulePage moduleKey="documents">
      {docs.length === 0 ? (
        <EmptyState icon={<FileText />} title={t('noDocuments')} />
      ) : (
        <Table searchLabel={tc('searchTable')} sticky>
          <thead>
            <tr>
              <Th>{t('document')}</Th>
              <Th>{t('status')}</Th>
              <Th>{t('version')}</Th>
              <Th>{t('owner')}</Th>
              <Th>{t('approvedAt')}</Th>
              <Th>{t('expires')}</Th>
              <Th>{t('requirements')}</Th>
            </tr>
          </thead>
          <tbody>
            {docs.map((d) => (
              <tr key={d.id}>
                <Td>
                  <Link
                    href={`/documents/${d.id}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {d.name}
                  </Link>
                </Td>
                <Td>
                  <ToneBadge tone={DOC_TONE[d.status]!}>{td(d.status)}</ToneBadge>
                </Td>
                <Td>{d.currentVersion?.versionLabel ?? '—'}</Td>
                <Td>{d.owner?.user.name ?? d.owner?.user.email ?? t('noOwner')}</Td>
                <Td>{formatDate(d.approvedAt, tz)}</Td>
                <Td>
                  <ExpiryCell
                    expiresAt={d.expiresAt}
                    approvedAt={d.approvedAt}
                    reviewPeriodMonths={d.reviewPeriodMonths}
                    tz={tz}
                  />
                </Td>
                <Td className="max-w-64 truncate text-xs text-muted">
                  {[...new Set(d.requirements.map((r) => r.requirement.code))].join(', ')}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </ModulePage>
  );
}
