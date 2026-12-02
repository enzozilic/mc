import { setDocumentOwner } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => {
  const d = await setDocumentOwner(ctx, id, await readJson(req));
  return { document: { id: d.id, ownerMembershipId: d.ownerMembershipId } };
});
