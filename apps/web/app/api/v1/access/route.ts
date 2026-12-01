import { grantAccess } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext('sgsi:write', async (req, ctx) => ({
  grant: await grantAccess(ctx, await readJson(req)),
}));
