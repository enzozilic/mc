import { getTranslations } from 'next-intl/server';
import { formatDate } from '@atalaya/core';

const DAY = 86_400_000;

/**
 * Fecha de vencimiento con cuánto falta (o cuánto lleva vencido). Los borradores aún no
 * vencen: su plazo empieza al aprobarse, según el período de revisión.
 */
export async function ExpiryCell({
  expiresAt,
  approvedAt,
  reviewPeriodMonths,
  tz,
  now = new Date(),
}: {
  expiresAt: Date | null;
  approvedAt: Date | null;
  reviewPeriodMonths: number;
  tz: string;
  now?: Date;
}) {
  const t = await getTranslations('sgsi.ui');
  const every = t('reviewEvery', { months: reviewPeriodMonths });
  if (!approvedAt || !expiresAt)
    return (
      <span className="block leading-tight">
        <span className="text-muted">{t('expiresOnApproval')}</span>
        <span className="block text-xs text-subtle">{every}</span>
      </span>
    );
  const days = Math.ceil((expiresAt.getTime() - now.getTime()) / DAY);
  const rel =
    days < 0
      ? t('expiredAgo', { count: -days })
      : days === 0
        ? t('expiresToday')
        : t('expiresIn', { count: days });
  const tone = days < 0 ? 'text-danger' : days <= 30 ? 'text-warning' : 'text-subtle';
  return (
    <span className="block leading-tight whitespace-nowrap">
      {formatDate(expiresAt, tz)}
      <span className={`block text-xs ${tone}`}>
        {rel} · {every}
      </span>
    </span>
  );
}
