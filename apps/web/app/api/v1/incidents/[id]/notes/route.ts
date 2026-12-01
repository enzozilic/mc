import { addIncidentNote } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => {
  await addIncidentNote(ctx, id, await readJson(req));
  return { ok: true };
});
