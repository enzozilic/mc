import { updateTrustProfile } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext('trustReport:edit', async (req, ctx) => {
  await updateTrustProfile(ctx, await readJson(req));
  return { ok: true };
});
