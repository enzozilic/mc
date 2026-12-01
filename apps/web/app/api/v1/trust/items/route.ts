import { addTrustItem } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext('trustReport:edit', async (req, ctx) => ({
  item: await addTrustItem(ctx, await readJson(req)),
}));
