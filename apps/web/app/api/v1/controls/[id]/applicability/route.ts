import { setControlApplicability } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PUT = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => ({
  applicability: await setControlApplicability(ctx, id, await readJson(req)),
}));
