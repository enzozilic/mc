import { getTranslations } from 'next-intl/server';
import { can, getCompany } from '@atalaya/core';
import { Card, Table, Td, Th } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { EntityForm, RowAction } from '@/components/registers/client';
import { UploadForm } from '@/components/sgsi/client';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

export const metadata = { title: 'Empresa' };

const ZONES = Intl.supportedValuesOf('timeZone');

export default async function CompanyPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'organization:read')) return <ModulePage moduleKey="company" />;
  const [{ org, committee, people }, t, reason] = await Promise.all([
    getCompany(ctx),
    getTranslations('workspace.company'),
    reasonResolver(ctx),
  ]);
  const manage = reason('organization:update');
  return (
    <ModulePage moduleKey="company">
      <Card className="space-y-3">
        <h2 className="font-semibold">{t('profile')}</h2>
        <EntityForm
          fields={[
            { name: 'name', label: t('name'), type: 'text', required: true },
            {
              name: 'timezone',
              label: t('timezone'),
              type: 'select',
              required: true,
              options: ZONES.map((z) => ({ value: z, label: z })),
            },
          ]}
          url="/api/v1/organization"
          method="PATCH"
          submitLabel={t('save')}
          resetOnSuccess={false}
          initial={{ name: org.name, timezone: org.timezone }}
          disabledReason={manage}
        />
        <p className="text-xs text-muted">{t('timezoneHelp')}</p>
      </Card>
      <Card className="space-y-3">
        <h2 className="font-semibold">{t('logo')}</h2>
        {org.logoFileId ? (
          // eslint-disable-next-line @next/next/no-img-element -- archivo privado servido por la API con sesión
          <img
            src={`/api/v1/organization/logo?v=${org.logoFileId}`}
            alt={t('logo')}
            className="h-16 w-auto rounded border border-border bg-white p-1"
          />
        ) : null}
        <UploadForm
          url="/api/v1/organization/logo"
          label={t('uploadLogo')}
          disabledReason={manage}
        />
      </Card>
      <Card className="space-y-3">
        <h2 className="font-semibold">{t('committee')}</h2>
        {committee.length === 0 ? (
          <p className="text-sm text-muted">{t('noCommittee')}</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{t('person')}</Th>
                <Th>{t('role')}</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {committee.map((m) => (
                <tr key={m.id}>
                  <Td>
                    {m.person.firstName} {m.person.lastName}
                    <span className="block text-xs text-muted">{m.person.email}</span>
                  </Td>
                  <Td>{m.roleInCommittee}</Td>
                  <Td>
                    <RowAction
                      url={`/api/v1/organization/committee/${m.id}`}
                      method="DELETE"
                      label={t('remove')}
                      variant="danger"
                      disabledReason={manage}
                    />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <EntityForm
          fields={[
            {
              name: 'personId',
              label: t('person'),
              type: 'select',
              required: true,
              options: people.map((p) => ({ value: p.id, label: `${p.firstName} ${p.lastName}` })),
            },
            { name: 'roleInCommittee', label: t('role'), type: 'text', required: true },
          ]}
          url="/api/v1/organization/committee"
          submitLabel={t('add')}
          disabledReason={manage}
        />
      </Card>
    </ModulePage>
  );
}
