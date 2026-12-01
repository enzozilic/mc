import { createControlEvidence } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => {
  const ev = await createControlEvidence(ctx, id, await readJson(req));
  return { evidence: { id: ev.id } };
});
