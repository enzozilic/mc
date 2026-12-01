import { setAccessEvidence } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => ({
  grant: await setAccessEvidence(ctx, id, await readJson(req)),
}));
