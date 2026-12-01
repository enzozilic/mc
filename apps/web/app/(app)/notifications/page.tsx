import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Bell } from 'lucide-react';
import {
  formatDateTime,
  getEmailPreferences,
  listNotifications,
  NOTIFICATION_TYPES,
} from '@atalaya/core';
import { Card, EmptyState } from '@atalaya/ui';
import { EmailPreferencesForm } from '@/components/shell/email-preferences';
import { RowAction } from '@/components/registers/client';
import { getPageContext } from '@/lib/context';

export const metadata = { title: 'Notificaciones' };

/** Accesible para todos los roles: cada persona ve solo sus notificaciones. */
export default async function NotificationsPage() {
  const ctx = await getPageContext();
  const [{ items, unread }, prefs, t] = await Promise.all([
    listNotifications(ctx, { limit: 100 }),
    getEmailPreferences(ctx),
    getTranslations('notifications'),
  ]);
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Bell aria-hidden className="size-6 text-primary" />
          {t('title')}
        </h1>
        {unread > 0 ? (
          <RowAction
            url="/api/v1/notifications"
            method="PATCH"
            body={{ all: true }}
            label={t('markAll')}
            disabledReason={null}
          />
        ) : null}
      </div>
      {items.length === 0 ? (
        <EmptyState icon={<Bell />} title={t('empty')} />
      ) : (
        <ul className="space-y-2">
          {items.map((i) => (
            <li
              key={i.id}
              className={`rounded-md border border-border bg-surface p-3 ${i.read ? '' : 'border-primary/40'}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className={i.read ? '' : 'font-medium'}>
                  {!i.read ? <span className="sr-only">{t('unread')}: </span> : null}
                  {i.link ? (
                    <Link href={i.link} className="hover:underline">
                      {i.title}
                    </Link>
                  ) : (
                    i.title
                  )}
                </span>
                <span className="text-xs text-muted">
                  {formatDateTime(i.createdAt, ctx.organization.timezone)}
                </span>
              </div>
              {i.body ? <p className="text-sm text-muted">{i.body}</p> : null}
            </li>
          ))}
        </ul>
      )}
      <Card className="space-y-3">
        <h2 className="font-semibold">{t('emailTitle')}</h2>
        <p className="text-xs text-muted">{t('emailHelp')}</p>
        <EmailPreferencesForm
          initial={prefs}
          labels={Object.fromEntries(
            NOTIFICATION_TYPES.map((k) => [
              k,
              t(`types.${k.replace('.', '_')}` as 'types.task_assigned'),
            ]),
          )}
          saveLabel={t('save')}
        />
      </Card>
    </div>
  );
}
