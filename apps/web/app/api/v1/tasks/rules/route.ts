import { upsertAssignmentRule } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext('settings:manage', async (req, ctx) => ({
  rule: await upsertAssignmentRule(ctx, await readJson(req)),
}));
