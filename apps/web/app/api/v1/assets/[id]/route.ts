import { deleteAsset, updateAsset } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => ({
  asset: await updateAsset(ctx, id, await readJson(req)),
}));

export const DELETE = withContext<{ id: string }>('sgsi:write', async (_req, ctx, { id }) => {
  await deleteAsset(ctx, id);
  return { ok: true };
});
