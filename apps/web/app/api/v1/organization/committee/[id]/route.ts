import { removeCommitteeMember } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const DELETE = withContext<{ id: string }>(
  'organization:update',
  async (_req, ctx, { id }) => {
    await removeCommitteeMember(ctx, id);
    return { ok: true };
  },
);
