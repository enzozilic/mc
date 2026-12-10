import { getTranslations } from 'next-intl/server';
import { Users } from 'lucide-react';
import { can, formatDateOnly, listStaff } from '@atalaya/core';
import { Card, EmptyState, Table, Td, Th } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import {
  CsvImport,
  EntityForm,
  PromptAction,
  type FieldSpec,
  ActionSheet,
} from '@/components/registers/client';
import { ToneBadge } from '@/components/sgsi/badges';
import { getPageContext } from '@/lib/context';
import { reasonResolver } from '@/lib/reasons';

export const metadata = { title: 'Personal' };

export default async function StaffPage() {
  const ctx = await getPageContext();
  const tc = await getTranslations('common');
  if (!can(ctx.membership.role, 'sgsi:read')) return <ModulePage moduleKey="staff" />;
  const [[people, departments], t, reason] = await Promise.all([
    listStaff(ctx),
    getTranslations('registers'),
    reasonResolver(ctx),
  ]);
  const write = reason('sgsi:write');
  const fields: FieldSpec[] = [
    { name: 'firstName', label: t('f.firstName'), type: 'text', required: true },
    { name: 'lastName', label: t('f.lastName'), type: 'text', required: true },
    { name: 'email', label: t('f.email'), type: 'email', required: true },
    {
      name: 'departmentId',
      label: t('f.department'),
      type: 'select',
      options: departments.map((d) => ({ value: d.id, label: d.name })),
    },
    { name: 'position', label: t('f.position'), type: 'text' },
    { name: 'hireDate', label: t('f.hireDate'), type: 'date' },
  ];
  const incomplete = people.filter(
    (p) => p.status === 'inactive' && p.accessGrants.length > 0,
  ).length;

  return (
    <ModulePage
      moduleKey="staff"
      actions={
        <>
          <ActionSheet label={t('importCsv')} variant="secondary" icon="none">
            <CsvImport url="/api/v1/staff/import" disabledReason={write} />
          </ActionSheet>
          <ActionSheet label={t('newDepartment')} variant="secondary">
            <EntityForm
              fields={[{ name: 'name', label: t('f.name'), type: 'text', required: true }]}
              url="/api/v1/departments"
              submitLabel={t('newDepartment')}
              disabledReason={write}
            />
          </ActionSheet>
          <ActionSheet label={t('newPerson')}>
            <EntityForm
              fields={fields}
              url="/api/v1/staff"
              submitLabel={t('newPerson')}
              disabledReason={write}
            />
          </ActionSheet>
        </>
      }
    >
      {incomplete > 0 ? (
        <Card className="border-warning/40 bg-warning-soft text-sm text-fg" role="status">
          {t('incompleteOffboarding', { count: incomplete })}
        </Card>
      ) : null}
      {people.length === 0 ? (
        <EmptyState icon={<Users />} title={t('noPeople')} />
      ) : (
        <Table searchLabel={tc('searchTable')} sticky>
          <thead>
            <tr>
              <Th>{t('f.name')}</Th>
              <Th>{t('f.email')}</Th>
              <Th>{t('f.department')}</Th>
              <Th>{t('f.position')}</Th>
              <Th>{t('f.hireDate')}</Th>
              <Th>{t('f.status')}</Th>
              <Th>{t('f.activeAccess')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id}>
                <Td className="font-medium">
                  {p.firstName} {p.lastName}
                </Td>
                <Td>{p.email}</Td>
                <Td>{p.department?.name ?? '—'}</Td>
                <Td>{p.position ?? '—'}</Td>
                <Td>{formatDateOnly(p.hireDate)}</Td>
                <Td>
                  <ToneBadge tone={p.status === 'active' ? 'success' : 'neutral'}>
                    {t(`personStatus.${p.status}`)}
                  </ToneBadge>
                  {p.terminationDate ? (
                    <span className="block text-xs text-muted">
                      {formatDateOnly(p.terminationDate)}
                    </span>
                  ) : null}
                </Td>
                <Td>
                  {p.accessGrants.length > 0 && p.status === 'inactive' ? (
                    <ToneBadge tone="danger">{p.accessGrants.length}</ToneBadge>
                  ) : (
                    p.accessGrants.length
                  )}
                </Td>
                <Td>
                  {p.status === 'active' ? (
                    <PromptAction
                      url={`/api/v1/staff/${p.id}/terminate`}
                      label={t('terminate')}
                      field="terminationDate"
                      inputType="date"
                      disabledReason={write}
                    />
                  ) : null}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </ModulePage>
  );
}
