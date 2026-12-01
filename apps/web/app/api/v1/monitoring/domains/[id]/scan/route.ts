import { scanDomainNow } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const POST = withContext<{ id: string }>(
  'monitoring:manage',
  async (_req, ctx, { id }) => ({ summary: await scanDomainNow(ctx, id) }),
  { limit: 6 },
);
