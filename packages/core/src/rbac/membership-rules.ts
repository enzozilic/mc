import type { Role } from './permissions';

export type MembershipRuleError =
  | 'last_owner'
  | 'only_owner_manages_owners'
  | 'cannot_modify_self'
  | 'auditor_requires_expiry'
  | 'expiry_must_be_future';

export type RuleResult = { ok: true } | { ok: false; reason: MembershipRuleError };

const ok: RuleResult = { ok: true };
const fail = (reason: MembershipRuleError): RuleResult => ({ ok: false, reason });

interface ChangeRoleInput {
  actorRole: Role;
  actorMembershipId: string;
  targetMembershipId: string;
  targetRole: Role;
  newRole: Role;
  activeOwnerCount: number;
  expiresAt?: Date | null;
  now?: Date;
}

/** Reglas para cambiar el rol de un miembro. */
export function canChangeRole(i: ChangeRoleInput): RuleResult {
  if (i.actorMembershipId === i.targetMembershipId && i.actorRole !== 'owner') {
    return fail('cannot_modify_self');
  }
  if ((i.targetRole === 'owner' || i.newRole === 'owner') && i.actorRole !== 'owner') {
    return fail('only_owner_manages_owners');
  }
  if (i.targetRole === 'owner' && i.newRole !== 'owner' && i.activeOwnerCount <= 1) {
    return fail('last_owner');
  }
  return validateExpiry(i.newRole, i.expiresAt, i.now);
}

interface DisableInput {
  actorRole: Role;
  actorMembershipId: string;
  targetMembershipId: string;
  targetRole: Role;
  activeOwnerCount: number;
}

/** Reglas para desactivar a un miembro. */
export function canDisable(i: DisableInput): RuleResult {
  if (i.actorMembershipId === i.targetMembershipId) return fail('cannot_modify_self');
  if (i.targetRole === 'owner' && i.actorRole !== 'owner') return fail('only_owner_manages_owners');
  if (i.targetRole === 'owner' && i.activeOwnerCount <= 1) return fail('last_owner');
  return ok;
}

/** Reglas para invitar con un rol. */
export function canInviteRole(
  actorRole: Role,
  role: Role,
  expiresAt?: Date | null,
  now?: Date,
): RuleResult {
  if (role === 'owner' && actorRole !== 'owner') return fail('only_owner_manages_owners');
  return validateExpiry(role, expiresAt, now);
}

function validateExpiry(role: Role, expiresAt?: Date | null, now = new Date()): RuleResult {
  if (role === 'auditor' && !expiresAt) return fail('auditor_requires_expiry');
  if (expiresAt && expiresAt <= now) return fail('expiry_must_be_future');
  return ok;
}
