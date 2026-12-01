import { closeAccessReview } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const POST = withContext<{ id: string }>('sgsi:write', async (_req, ctx, { id }) => ({
  campaign: await closeAccessReview(ctx, id),
}));
