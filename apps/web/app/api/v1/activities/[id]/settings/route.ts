import { updateActivitySettings } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => {
  const a = await updateActivitySettings(ctx, id, await readJson(req));
  return { activity: { id: a.id, disabled: a.disabled, ownerMembershipId: a.ownerMembershipId } };
});
