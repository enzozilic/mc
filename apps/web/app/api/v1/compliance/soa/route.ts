import { exportSoaXlsx } from '@atalaya/core';
import { withContext } from '@/lib/api';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const GET = withContext('sgsi:read', async (_req, ctx) => {
  const bytes = await exportSoaXlsx(ctx);
  return new Response(Buffer.from(bytes), {
    headers: {
      'Content-Type': XLSX_MIME,
      'Content-Disposition': `attachment; filename="declaracion-aplicabilidad.xlsx"`,
      'Cache-Control': 'private, no-store',
    },
  });
});
