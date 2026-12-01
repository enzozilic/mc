import { describe, expect, it } from 'vitest';
import {
  can,
  canChangeRole,
  canDisable,
  canInviteRole,
  check,
  PERMISSIONS,
  permissionsFor,
  ROLES,
} from '../src/rbac';

describe('matriz RBAC', () => {
  it('owner tiene todos los permisos', () => {
    expect(permissionsFor('owner')).toHaveLength(Object.keys(PERMISSIONS).length);
  });

  it('sales solo ve y comparte el Reporte (más ayuda y datos de la organización)', () => {
    expect(permissionsFor('sales').sort()).toEqual(
      ['help:read', 'organization:read', 'trustReport:read', 'trustReport:share'].sort(),
    );
  });

  it('auditor solo accede a Auditoría', () => {
    expect(permissionsFor('auditor').sort()).toEqual(
      ['audit:export', 'audit:read', 'help:read', 'organization:read'].sort(),
    );
  });

  it('consultant revisa actividades y comenta, pero no edita el SGSI', () => {
    expect(can('consultant', 'activities:review')).toBe(true);
    expect(can('consultant', 'comments:create')).toBe(true);
    expect(can('consultant', 'sgsi:write')).toBe(false);
  });

  it('viewer no escribe ni gestiona miembros', () => {
    expect(can('viewer', 'sgsi:write')).toBe(false);
    expect(can('viewer', 'members:invite')).toBe(false);
  });

  it('check() explica qué roles se requieren', () => {
    const res = check('viewer', 'members:invite');
    expect(res).toEqual({
      allowed: false,
      permission: 'members:invite',
      requiredRoles: ['owner', 'admin'],
    });
  });

  it('todos los permisos referencian roles válidos', () => {
    for (const roles of Object.values(PERMISSIONS)) {
      for (const r of roles) expect(ROLES).toContain(r);
    }
  });
});

describe('reglas de membresía', () => {
  const base = { actorMembershipId: 'a', targetMembershipId: 'b', activeOwnerCount: 2 };

  it('no se puede degradar al último owner', () => {
    expect(
      canChangeRole({
        ...base,
        actorRole: 'owner',
        actorMembershipId: 'a',
        targetMembershipId: 'a',
        targetRole: 'owner',
        newRole: 'admin',
        activeOwnerCount: 1,
      }),
    ).toEqual({ ok: false, reason: 'last_owner' });
    expect(
      canDisable({ ...base, actorRole: 'owner', targetRole: 'owner', activeOwnerCount: 1 }),
    ).toEqual({ ok: false, reason: 'last_owner' });
  });

  it('un admin no puede gestionar owners ni promover a owner', () => {
    expect(
      canChangeRole({ ...base, actorRole: 'admin', targetRole: 'editor', newRole: 'owner' }),
    ).toEqual({ ok: false, reason: 'only_owner_manages_owners' });
    expect(
      canChangeRole({ ...base, actorRole: 'admin', targetRole: 'owner', newRole: 'viewer' }),
    ).toEqual({ ok: false, reason: 'only_owner_manages_owners' });
    expect(canInviteRole('admin', 'owner')).toEqual({
      ok: false,
      reason: 'only_owner_manages_owners',
    });
  });

  it('un admin no puede cambiarse su propio rol ni desactivarse', () => {
    expect(
      canChangeRole({
        ...base,
        actorRole: 'admin',
        targetMembershipId: 'a',
        targetRole: 'admin',
        newRole: 'viewer',
      }),
    ).toEqual({ ok: false, reason: 'cannot_modify_self' });
    expect(
      canDisable({ ...base, actorRole: 'owner', targetMembershipId: 'a', targetRole: 'owner' }),
    ).toEqual({ ok: false, reason: 'cannot_modify_self' });
  });

  it('el rol auditor exige fecha de expiración futura', () => {
    const now = new Date('2026-12-01T00:00:00Z');
    expect(canInviteRole('admin', 'auditor', null, now)).toEqual({
      ok: false,
      reason: 'auditor_requires_expiry',
    });
    expect(canInviteRole('admin', 'auditor', new Date('2026-11-01'), now)).toEqual({
      ok: false,
      reason: 'expiry_must_be_future',
    });
    expect(canInviteRole('admin', 'auditor', new Date('2027-01-01'), now)).toEqual({ ok: true });
  });

  it('caso normal permitido', () => {
    expect(
      canChangeRole({ ...base, actorRole: 'admin', targetRole: 'viewer', newRole: 'editor' }),
    ).toEqual({ ok: true });
  });
});
