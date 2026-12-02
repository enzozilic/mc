import { exportMatrixCsv, exportMatrixXlsx } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const GET = withContext<{ matrix: string }>('sgsi:read', async (req, ctx, { matrix }) => {
  const q = new URL(req.url).searchParams;
  const v = Number(q.get('version')) || undefined;
  const xlsx = q.get('format') === 'xlsx';
  const name = `matriz-${matrix.replace(/[^a-z_]/g, '')}${v ? `-v${v}` : ''}.${xlsx ? 'xlsx' : 'csv'}`;
  const body = xlsx
    ? Buffer.from(await exportMatrixXlsx(ctx, matrix, v))
    : await exportMatrixCsv(ctx, matrix, v);
  return new Response(body, {
    headers: {
      'Content-Type': xlsx
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'private, no-store',
    },
  });
});
