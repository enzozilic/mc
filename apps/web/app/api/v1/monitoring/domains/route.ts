import { addDomain } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext('monitoring:manage', async (req, ctx) => {
  const d = await addDomain(ctx, await readJson(req));
  return { domain: { id: d.id, hostname: d.hostname } };
});
