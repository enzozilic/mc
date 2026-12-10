import { setDocumentReviewPeriod } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => {
  const d = await setDocumentReviewPeriod(ctx, id, await readJson(req));
  return {
    document: {
      id: d.id,
      reviewPeriodMonths: d.reviewPeriodMonths,
      expiresAt: d.expiresAt,
      status: d.status,
    },
  };
});
