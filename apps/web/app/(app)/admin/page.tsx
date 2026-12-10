import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Building2, LogIn, Plus } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { formatDate, listAllOrganizations, platformAdminEmails, ROLES } from '@atalaya/core';
import { getSystemPrisma } from '@atalaya/db/unsafe';
import { Card, Table, Td, Th } from '@atalaya/ui';
import { SubmitButton } from '@/components/auth/submit-button';
import { getPageContext } from '@/lib/context';
import { AccessForm } from './access-form';
import { enterOrganizationAction } from './actions';

export const metadata = { title: 'Administración de plataforma' };

export default async function PlatformAdminPage() {
  const ctx = await getPageContext();
  if (!ctx.user.isPlatformAdmin) notFound();
  const [orgs, t, tr] = await Promise.all([
    listAllOrganizations(getSystemPrisma()),
    getTranslations('admin'),
    getTranslations('roles'),
  ]);
  const roles = ROLES.filter((r) => r !== 'owner').map((r) => ({ value: r, label: tr(r) }));
  const admins = [...platformAdminEmails()];
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary">
            <Building2 aria-hidden className="size-5" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
            <p className="text-sm text-muted">{t('subtitle')}</p>
          </div>
        </div>
        <Link
          href="/setup"
          className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-fg hover:bg-primary-hover"
        >
          <Plus aria-hidden className="size-4" />
          {t('newOrg')}
        </Link>
      </header>
      <Card className="space-y-3">
        <p className="text-sm text-muted">{t('howItWorks')}</p>
        <Table searchLabel={t('search')}>
          <thead>
            <tr>
              <Th>{t('organization')}</Th>
              <Th>{t('access')}</Th>
              <Th>{t('members')}</Th>
              <Th>{t('created')}</Th>
              <Th>
                <span className="sr-only">{t('actions')}</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {orgs.map((o) => (
              <tr key={o.id}>
                <Td>
                  <span className="font-medium">{o.name}</span>
                  {o.id === ctx.organization.id ? (
                    <span className="ml-2 text-xs text-primary">{t('current')}</span>
                  ) : null}
                  {o.allowedDomains.length === 0 ? (
                    <span className="block text-xs text-warning">{t('noDomains')}</span>
                  ) : null}
                </Td>
                <Td className="min-w-96">
                  <AccessForm
                    organizationId={o.id}
                    name={o.name}
                    domains={o.allowedDomains}
                    role={o.domainRole}
                    roles={roles}
                  />
                </Td>
                <Td>{o.members}</Td>
                <Td>{formatDate(o.createdAt, ctx.organization.timezone)}</Td>
                <Td>
                  {o.id === ctx.organization.id ? null : (
                    <form action={enterOrganizationAction}>
                      <input type="hidden" name="organizationId" value={o.id} />
                      <SubmitButton size="sm" variant="ghost" className="gap-1.5">
                        <LogIn aria-hidden className="size-4" />
                        {t('enter')}
                      </SubmitButton>
                    </form>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <p className="text-xs text-muted">
        {t('adminsNote', { list: admins.length ? admins.join(', ') : '—' })}
      </p>
    </div>
  );
}
