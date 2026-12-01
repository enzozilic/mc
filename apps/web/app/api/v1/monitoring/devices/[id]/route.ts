import { removeDevice } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const DELETE = withContext<{ id: string }>(
  'monitoring:manage',
  async (_req, ctx, { id }) => {
    await removeDevice(ctx, id);
    return { ok: true };
  },
);
