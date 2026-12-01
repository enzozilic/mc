import { revokeAccess } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => ({
  grant: await revokeAccess(ctx, id, await readJson(req)),
}));
