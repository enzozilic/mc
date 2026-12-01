import { createRisk } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext('sgsi:write', async (req, ctx) => ({
  risk: await createRisk(ctx, await readJson(req)),
}));
