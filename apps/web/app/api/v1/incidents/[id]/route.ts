import { updateIncident } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => {
  const i = await updateIncident(ctx, id, await readJson(req));
  return { incident: { id: i.id } };
});
