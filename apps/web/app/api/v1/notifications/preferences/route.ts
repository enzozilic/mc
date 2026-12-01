import { setEmailPreferences } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext('organization:read', async (req, ctx) => {
  await setEmailPreferences(ctx, await readJson(req));
  return { ok: true };
});
