import { setControlEvidenceApproval } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext<{ id: string }>('activities:approve', async (req, ctx, { id }) => {
  const ev = await setControlEvidenceApproval(ctx, id, await readJson(req));
  return { evidence: { id: ev.id, status: ev.status } };
});
