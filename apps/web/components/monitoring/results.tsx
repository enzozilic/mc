import { getTranslations } from 'next-intl/server';
import { formatDateTime } from '@atalaya/core';
import { Table, Td, Th } from '@atalaya/ui';
import { ToneBadge } from '@/components/sgsi/badges';

export const OUTCOME_TONE = { pass: 'success', fail: 'danger', error: 'neutral' } as const;

export interface ResultRow {
  id: string;
  targetRef: string;
  status: 'pass' | 'fail' | 'error';
  firstFailedAt: Date | null;
  details: unknown;
  check: { title: string; severity: string; remediation: string | null };
}

/** Tabla de resultados de chequeos (compartida por dominios, apps y cloud). */
export async function ResultsTable({
  rows,
  timeZone,
  showTarget = false,
}: {
  rows: ResultRow[];
  timeZone: string;
  showTarget?: boolean;
}) {
  const t = await getTranslations('monitoring');
  const sorted = [...rows].sort(
    (a, b) =>
      ['fail', 'error', 'pass'].indexOf(a.status) - ['fail', 'error', 'pass'].indexOf(b.status),
  );
  return (
    <Table>
      <thead>
        <tr>
          <Th>{t('check')}</Th>
          {showTarget ? <Th>{t('account')}</Th> : null}
          <Th>{t('result')}</Th>
          <Th>{t('remediation')}</Th>
        </tr>
      </thead>
      <tbody>
        {sorted.map((r) => (
          <tr key={r.id}>
            <Td>
              <span className="font-medium">{r.check.title}</span>
              <span className="block text-xs text-muted">
                {t(`severity.${r.check.severity}` as 'severity.high')}
              </span>
            </Td>
            {showTarget ? (
              <Td className="text-xs">{r.targetRef.replace(/^[a-z_]+:/, '')}</Td>
            ) : null}
            <Td>
              <ToneBadge tone={OUTCOME_TONE[r.status]}>{t(`outcome.${r.status}`)}</ToneBadge>
              {r.status === 'fail' && r.firstFailedAt ? (
                <span className="block text-xs text-muted">
                  {t('failingSince')} {formatDateTime(r.firstFailedAt, timeZone)}
                </span>
              ) : null}
            </Td>
            <Td className="max-w-md text-xs text-muted">
              {r.status === 'pass' ? '' : r.check.remediation}
            </Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
