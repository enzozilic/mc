import { revokeIngestToken } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const DELETE = withContext<{ id: string }>(
  'monitoring:manage',
  async (_req, ctx, { id }) => {
    await revokeIngestToken(ctx, id);
    return { ok: true };
  },
);
