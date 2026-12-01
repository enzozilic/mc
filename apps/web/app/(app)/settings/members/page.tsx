import { getTranslations } from 'next-intl/server';
import {
  can,
  check,
  daysBetween,
  formatDate,
  formatDateTime,
  listMembers,
  ROLES,
  type Role,
} from '@atalaya/core';
import { ModulePage } from '@/components/module-page';
import { getPageContext } from '@/lib/context';
import { MembersManager, type MemberRow, type InvitationRow } from './members-manager';

export const metadata = { title: 'Miembros' };

export default async function MembersPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'members:read')) return <ModulePage moduleKey="members" />;

  const [{ members, invitations }, tr, trules, trd] = await Promise.all([
    listMembers(ctx),
    getTranslations('roles'),
    getTranslations('rules'),
    getTranslations('roleDescriptions'),
  ]);
  const tz = ctx.organization.timezone;
  const actor = ctx.membership.role;
  const now = new Date();
  const requires = (perm: Parameters<typeof check>[1]) => {
    const c = check(actor, perm);
    return c.allowed
      ? null
      : trules('requiresRoles', { roles: c.requiredRoles.map((r) => tr(r)).join(', ') });
  };
  const updateReason = requires('members:update');
  const inviteReason = requires('members:invite');

  const rows: MemberRow[] = members.map((m) => {
    const isSelf = m.id === ctx.membership.id;
    let reason = updateReason;
    if (!reason && isSelf && actor !== 'owner') reason = trules('cannot_modify_self');
    if (!reason && m.role === 'owner' && actor !== 'owner')
      reason = trules('only_owner_manages_owners');
    let statusReason = reason;
    if (!statusReason && isSelf) statusReason = trules('cannot_modify_self');
    return {
      id: m.id,
      name: m.user.name ?? m.user.email,
      email: m.user.email,
      role: m.role as Role,
      status: m.status,
      isSelf,
      lastSeen: m.lastSeenAt ? formatDateTime(m.lastSeenAt, tz) : null,
      inactive90: !m.lastSeenAt
        ? daysBetween(m.createdAt, now) > 90
        : daysBetween(m.lastSeenAt, now) > 90,
      expires: m.expiresAt ? formatDate(m.expiresAt, tz) : null,
      roleDisabledReason: reason,
      statusDisabledReason: statusReason,
    };
  });
  const invites: InvitationRow[] = invitations.map((i) => ({
    id: i.id,
    email: i.email,
    role: i.role as Role,
    sentOn: formatDate(i.createdAt, tz),
    expiresOn: formatDate(i.expiresAt, tz),
    expired: i.expiresAt <= now,
  }));
  const roleOptions = ROLES.filter((r) => actor === 'owner' || r !== 'owner').map((r) => ({
    value: r,
    label: tr(r),
    description: trd(r),
  }));

  return (
    <ModulePage moduleKey="members">
      <MembersManager
        rows={rows}
        invitations={invites}
        roleOptions={roleOptions}
        inviteDisabledReason={inviteReason}
      />
    </ModulePage>
  );
}
