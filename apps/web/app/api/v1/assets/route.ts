import { createAsset } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext('sgsi:write', async (req, ctx) => ({
  asset: await createAsset(ctx, await readJson(req)),
}));
