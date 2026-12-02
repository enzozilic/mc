import { decideTrustAccess } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext<{ id: string }>(
  'trustReport:share',
  async (req, ctx, { id }) => {
    const r = await decideTrustAccess(ctx, id, await readJson(req));
    return { request: { id: r.id, status: r.status } };
  },
  { limit: 60 },
);
