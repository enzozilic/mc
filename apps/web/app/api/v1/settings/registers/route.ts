import { updateRegisterSettings } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext('settings:manage', async (req, ctx) => {
  await updateRegisterSettings(ctx, await readJson(req));
  return { ok: true };
});
