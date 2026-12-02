import { adoptRiskSuggestion, listRiskSuggestions } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const GET = withContext('sgsi:read', async (_req, ctx) => ({
  suggestions: await listRiskSuggestions(ctx),
}));

export const POST = withContext(
  'sgsi:write',
  async (req, ctx) => ({ risk: { id: (await adoptRiskSuggestion(ctx, await readJson(req))).id } }),
  { limit: 60 },
);
