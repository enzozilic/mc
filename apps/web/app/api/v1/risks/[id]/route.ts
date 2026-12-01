import { deleteRisk, updateRisk } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => ({
  risk: await updateRisk(ctx, id, await readJson(req)),
}));

export const DELETE = withContext<{ id: string }>('sgsi:write', async (_req, ctx, { id }) => {
  await deleteRisk(ctx, id);
  return { ok: true };
});
