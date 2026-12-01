import { inviteMember, listMembers } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const GET = withContext('members:read', async (_req, ctx) => {
  const { members, invitations } = await listMembers(ctx);
  return {
    members: members.map((m) => ({
      id: m.id,
      role: m.role,
      status: m.status,
      expiresAt: m.expiresAt,
      lastSeenAt: m.lastSeenAt,
      user: { name: m.user.name, email: m.user.email },
    })),
    invitations: invitations.map((i) => ({
      id: i.id,
      email: i.email,
      role: i.role,
      expiresAt: i.expiresAt,
      createdAt: i.createdAt,
    })),
  };
});

export const POST = withContext(
  'members:invite',
  async (req, ctx) => {
    const inv = await inviteMember(ctx, await readJson(req));
    return {
      invitation: { id: inv.id, email: inv.email, role: inv.role, expiresAt: inv.expiresAt },
    };
  },
  { limit: 20, windowSeconds: 60 },
);
