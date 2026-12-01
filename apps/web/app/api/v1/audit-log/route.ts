import { listAuditLog } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const GET = withContext('auditLog:read', async (req, ctx) => {
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  return listAuditLog(ctx, sp);
});
