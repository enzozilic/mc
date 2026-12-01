import { transitionIncident } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => {
  const i = await transitionIncident(ctx, id, await readJson(req));
  return { incident: { id: i.id, status: i.status } };
});
