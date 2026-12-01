import { listMatrixSnapshots, saveMatrixSnapshot } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const GET = withContext<{ matrix: string }>('sgsi:read', async (_req, ctx, { matrix }) => ({
  snapshots: await listMatrixSnapshots(ctx, matrix),
}));

export const POST = withContext<{ matrix: string }>('sgsi:write', async (req, ctx, { matrix }) => {
  const s = await saveMatrixSnapshot(ctx, matrix, await readJson(req));
  return { snapshot: { id: s.id, version: s.version } };
});
