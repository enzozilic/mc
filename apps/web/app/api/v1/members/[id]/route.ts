import { changeMemberRole, setMemberStatus } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext<{ id: string }>('members:update', async (req, ctx, { id }) => {
  const body = (await readJson(req)) as Record<string, unknown>;
  const updated =
    'status' in body ? await setMemberStatus(ctx, id, body) : await changeMemberRole(ctx, id, body);
  return {
    member: {
      id: updated.id,
      role: updated.role,
      status: updated.status,
      expiresAt: updated.expiresAt,
    },
  };
});
