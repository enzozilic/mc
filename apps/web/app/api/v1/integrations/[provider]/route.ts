import { connectIntegration, disconnectIntegration } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext<{ provider: string }>(
  'integrations:manage',
  async (req, ctx, { provider }) => connectIntegration(ctx, provider, await readJson(req)),
  { limit: 10 },
);

export const DELETE = withContext<{ provider: string }>(
  'integrations:manage',
  async (_req, ctx, { provider }) => {
    await disconnectIntegration(ctx, provider);
    return { ok: true };
  },
);
