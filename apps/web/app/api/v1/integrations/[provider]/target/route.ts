import { setIntegrationTarget } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

/** Organización de GitHub o sitio de Jira a revisar cuando la cuenta tiene varios. */
export const PATCH = withContext<{ provider: string }>(
  'integrations:manage',
  async (req, ctx, { provider }) => {
    await setIntegrationTarget(ctx, provider, await readJson(req));
    return { ok: true };
  },
);
