import { removeTrustItem } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const DELETE = withContext<{ id: string }>('trustReport:edit', async (_req, ctx, { id }) => {
  await removeTrustItem(ctx, id);
  return { ok: true };
});
