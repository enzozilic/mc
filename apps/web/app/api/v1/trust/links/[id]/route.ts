import { revokeShareLink } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const DELETE = withContext<{ id: string }>(
  'trustReport:share',
  async (_req, ctx, { id }) => {
    await revokeShareLink(ctx, id);
    return { ok: true };
  },
);
