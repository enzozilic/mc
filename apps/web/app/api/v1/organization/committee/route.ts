import { addCommitteeMember } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext('organization:update', async (req, ctx) => ({
  member: await addCommitteeMember(ctx, await readJson(req)),
}));
