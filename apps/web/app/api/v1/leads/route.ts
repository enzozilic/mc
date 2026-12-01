import { requestFramework } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext(
  'organization:read',
  async (req, ctx) => {
    const lead = await requestFramework(ctx, await readJson(req));
    return { lead: { id: lead.id } };
  },
  { limit: 5 },
);
