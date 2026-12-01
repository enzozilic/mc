import { updatePerson } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => ({
  person: await updatePerson(ctx, id, await readJson(req)),
}));
