import { deleteControlEvidence, updateControlEvidence } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => {
  const ev = await updateControlEvidence(ctx, id, await readJson(req));
  return { evidence: { id: ev.id, status: ev.status } };
});

export const DELETE = withContext<{ id: string }>('sgsi:write', async (_req, ctx, { id }) => {
  await deleteControlEvidence(ctx, id);
  return { ok: true };
});
