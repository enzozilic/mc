import { updateCompany } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext('organization:update', async (req, ctx) => {
  const org = await updateCompany(ctx, await readJson(req));
  return { organization: { id: org.id, name: org.name, timezone: org.timezone } };
});
