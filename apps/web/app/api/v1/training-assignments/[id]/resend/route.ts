import { resendTrainingLink } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const POST = withContext<{ id: string }>(
  'sgsi:write',
  async (_req, ctx, { id }) => {
    await resendTrainingLink(ctx, id);
    return { ok: true };
  },
  { limit: 30 },
);
