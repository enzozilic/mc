import { createAccessReview } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext('sgsi:write', async (req, ctx) => ({
  campaign: await createAccessReview(ctx, await readJson(req)),
}));
