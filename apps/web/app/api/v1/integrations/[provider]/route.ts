import { connectIntegration, disconnectIntegration } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext<{ provider: string }>(
  'integrations:manage',
  // Los inventarios (GravityZone) se importan en el worker: la respuesta es inmediata.
  async (req, ctx, { provider }) =>
    connectIntegration(ctx, provider, await readJson(req), { background: true }),
  { limit: 10 },
);

export const DELETE = withContext<{ provider: string }>(
  'integrations:manage',
  async (_req, ctx, { provider }) => {
    await disconnectIntegration(ctx, provider);
    return { ok: true };
  },
);
