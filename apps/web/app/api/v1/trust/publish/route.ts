import { setTrustPublished } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext('trustReport:edit', async (req, ctx) => {
  const r = await setTrustPublished(ctx, await readJson(req));
  return { status: r.status };
});
