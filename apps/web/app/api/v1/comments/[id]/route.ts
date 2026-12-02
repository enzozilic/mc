import { deleteComment } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const DELETE = withContext<{ id: string }>('comments:create', async (_req, ctx, { id }) => {
  await deleteComment(ctx, id);
  return { ok: true };
});
