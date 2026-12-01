import { decideAccessReviewItem } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => ({
  item: await decideAccessReviewItem(ctx, id, await readJson(req)),
}));
