import { syncIntegrationNow } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const POST = withContext<{ provider: string }>(
  'integrations:manage',
  async (_req, ctx, { provider }) => syncIntegrationNow(ctx, provider),
  { limit: 6 },
);
