import { createIncident } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext('sgsi:write', async (req, ctx) => {
  const i = await createIncident(ctx, await readJson(req));
  return { incident: { id: i.id, code: i.code } };
});
