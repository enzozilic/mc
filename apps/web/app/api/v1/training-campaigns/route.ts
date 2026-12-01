import { launchTrainingCampaign } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext(
  'sgsi:write',
  async (req, ctx) => {
    const r = await launchTrainingCampaign(ctx, await readJson(req));
    return { campaign: { id: r.campaign.id }, assigned: r.assigned };
  },
  { limit: 10 },
);
