import { setTrustFramework } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext('trustReport:edit', async (req, ctx) => {
  await setTrustFramework(ctx, await readJson(req));
  return { ok: true };
});
