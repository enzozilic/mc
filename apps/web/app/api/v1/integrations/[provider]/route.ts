import { connectAws, connectIntegration, disconnectIntegration } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext<{ provider: string }>(
  'integrations:manage',
  // AWS: rol de IAM (se valida al instante). GravityZone y GitHub con token: clave de API,
  // y los inventarios se importan en el worker (respuesta inmediata).
  async (req, ctx, { provider }) =>
    provider === 'aws'
      ? connectAws(ctx, await readJson(req))
      : connectIntegration(ctx, provider, await readJson(req), { background: true }),
  { limit: 10 },
);

export const DELETE = withContext<{ provider: string }>(
  'integrations:manage',
  async (_req, ctx, { provider }) => {
    await disconnectIntegration(ctx, provider);
    return { ok: true };
  },
);
