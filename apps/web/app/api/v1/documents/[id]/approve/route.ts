import { approveDocument } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const POST = withContext<{ id: string }>('activities:approve', async (_req, ctx, { id }) => {
  const d = await approveDocument(ctx, id);
  return { document: { id: d.id, status: d.status, expiresAt: d.expiresAt } };
});
