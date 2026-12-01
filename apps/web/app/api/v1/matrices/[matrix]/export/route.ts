import { exportMatrixCsv } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const GET = withContext<{ matrix: string }>('sgsi:read', async (req, ctx, { matrix }) => {
  const v = Number(new URL(req.url).searchParams.get('version')) || undefined;
  const csv = await exportMatrixCsv(ctx, matrix, v);
  const name = `matriz-${matrix}${v ? `-v${v}` : ''}.csv`;
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'private, no-store',
    },
  });
});
