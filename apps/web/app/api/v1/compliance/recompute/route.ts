import { recomputeCompliance } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const POST = withContext(
  'sgsi:write',
  async (_req, ctx) => recomputeCompliance(ctx.db, ctx.organization.id),
  { limit: 6 },
);
