import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { can, formatDateTime, listAuditLog } from '@atalaya/core';
import {
  Button,
  buttonVariants,
  EmptyState,
  Input,
  Label,
  Select,
  Table,
  Td,
  Th,
} from '@atalaya/ui';
import { History } from 'lucide-react';
import { ModulePage } from '@/components/module-page';
import { getPageContext } from '@/lib/context';

export const metadata = { title: 'Registro de auditoría' };

type SP = Record<string, string | undefined>;

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await getPageContext();
  const tc = await getTranslations('common');
  if (!can(ctx.membership.role, 'auditLog:read')) return <ModulePage moduleKey="auditLog" />;
  const sp = await searchParams;
  const filters = {
    entityType: sp.entityType || undefined,
    action: sp.action || undefined,
    from: sp.from ? `${sp.from}T00:00:00` : undefined,
    to: sp.to ? `${sp.to}T23:59:59` : undefined,
    page: sp.page ?? '1',
  };
  const [data, t] = await Promise.all([listAuditLog(ctx, filters), getTranslations('auditLog')]);
  const tz = ctx.organization.timezone;
  const pageHref = (page: number) => {
    const q = new URLSearchParams(
      Object.entries({ ...sp, page: String(page) }).filter(([, v]) => v) as [string, string][],
    );
    return `/settings/audit-log?${q.toString()}`;
  };

  return (
    <ModulePage moduleKey="auditLog">
      <form
        method="get"
        className="grid gap-3 rounded-lg border border-border bg-surface p-4 md:grid-cols-5 md:items-end"
        role="search"
        aria-label={t('apply')}
      >
        <div className="space-y-1.5">
          <Label htmlFor="f-entity">{t('filterEntity')}</Label>
          <Select id="f-entity" name="entityType" defaultValue={sp.entityType ?? ''}>
            <option value="">—</option>
            {data.entityTypes.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-action">{t('filterAction')}</Label>
          <Input id="f-action" name="action" defaultValue={sp.action ?? ''} placeholder="member." />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-from">{t('from')}</Label>
          <Input id="f-from" name="from" type="date" defaultValue={sp.from ?? ''} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-to">{t('to')}</Label>
          <Input id="f-to" name="to" type="date" defaultValue={sp.to ?? ''} />
        </div>
        <Button type="submit">{t('apply')}</Button>
      </form>

      {data.rows.length === 0 ? (
        <EmptyState icon={<History />} title={t('empty')} />
      ) : (
        <>
          <Table searchLabel={tc('searchTable')} sticky>
            <thead>
              <tr>
                <Th>{t('when')}</Th>
                <Th>{t('actor')}</Th>
                <Th>{t('action')}</Th>
                <Th>{t('entity')}</Th>
                <Th>{t('details')}</Th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id}>
                  <Td className="whitespace-nowrap">{formatDateTime(r.at, tz)}</Td>
                  <Td>
                    {r.actor ? (
                      (r.actor.name ?? r.actor.email)
                    ) : (
                      <span className="text-muted">{t('system')}</span>
                    )}
                  </Td>
                  <Td>
                    <code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">{r.action}</code>
                  </Td>
                  <Td className="text-xs">
                    {r.entityType}
                    {r.entityId ? <span className="block text-muted">{r.entityId}</span> : null}
                  </Td>
                  <Td className="max-w-xs">
                    {r.before || r.after ? (
                      <details>
                        <summary className="cursor-pointer text-xs text-primary">
                          {t('details')}
                        </summary>
                        <pre className="mt-1 overflow-x-auto text-[11px]">
                          {JSON.stringify({ before: r.before, after: r.after }, null, 2)}
                        </pre>
                      </details>
                    ) : (
                      '—'
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <nav aria-label="Paginación" className="flex items-center justify-between text-sm">
            <span className="text-muted">
              {data.total} · {data.page}/{data.pages}
            </span>
            <div className="flex gap-2">
              {data.page > 1 && (
                <Link
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  href={pageHref(data.page - 1)}
                >
                  {t('prev')}
                </Link>
              )}
              {data.page < data.pages && (
                <Link
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  href={pageHref(data.page + 1)}
                >
                  {t('next')}
                </Link>
              )}
            </div>
          </nav>
        </>
      )}
    </ModulePage>
  );
}
