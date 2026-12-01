import { resendInvitation, revokeInvitation } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const DELETE = withContext<{ id: string }>('members:invite', async (_req, ctx, { id }) => {
  await revokeInvitation(ctx, id);
  return { ok: true };
});

/** POST = reenviar (genera un token nuevo y renueva el vencimiento). */
export const POST = withContext<{ id: string }>(
  'members:invite',
  async (_req, ctx, { id }) => {
    const inv = await resendInvitation(ctx, id);
    return { invitation: { id: inv.id, expiresAt: inv.expiresAt } };
  },
  { limit: 10, windowSeconds: 60 },
);
