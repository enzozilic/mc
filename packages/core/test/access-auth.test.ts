import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestPrisma, resetDatabase } from '@atalaya/db/testing';
import {
  checkPassword,
  confirmEmail,
  createOrganization,
  enterOrganizationAsPlatformAdmin,
  hashPassword,
  isEmailAllowed,
  joinOrganizationsByDomain,
  listUserOrganizations,
  registerWithPassword,
  requestPasswordReset,
  resetPassword,
  setOrganizationAccess,
  syncPlatformAdmin,
  verifyPassword,
} from '../src';

const prisma = createTestPrisma();
afterAll(() => prisma.$disconnect());
const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
});

async function adminWithOrg(domains: string[] = ['acme.cl']) {
  const admin = await prisma.user.create({
    data: { email: 'admin@panoptes.test', isPlatformAdmin: true },
  });
  const { organization } = await createOrganization(prisma, admin.id, {
    name: 'Acme',
    timezone: 'America/Santiago',
    allowedDomains: domains,
  });
  return { admin, org: organization };
}

describe('contraseñas', () => {
  it('hash scrypt verificable y distinto en cada llamada', async () => {
    const a = await hashPassword('Clave-segura-1');
    const b = await hashPassword('Clave-segura-1');
    expect(a).not.toBe(b);
    expect(a.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('Clave-segura-1', a)).toBe(true);
    expect(await verifyPassword('otra-clave-1', a)).toBe(false);
    expect(await verifyPassword('x', 'basura')).toBe(false);
  });
});

describe('registro, confirmación y restablecimiento', () => {
  beforeEach(() => resetDatabase(prisma));

  it('registrar exige confirmar el correo antes de entrar', async () => {
    const intent = await registerWithPassword(prisma, {
      name: 'Ana',
      email: 'Ana@Acme.cl',
      password: 'Clave-segura-1',
    });
    expect(intent?.kind).toBe('verify');
    expect(await checkPassword(prisma, 'ana@acme.cl', 'Clave-segura-1')).toEqual({
      error: 'unverified',
    });
    expect(await checkPassword(prisma, 'ana@acme.cl', 'mala-clave-1')).toEqual({
      error: 'invalid',
    });
    const userId = await confirmEmail(prisma, intent!.token);
    expect(userId).toBeTruthy();
    expect(await confirmEmail(prisma, intent!.token)).toBeNull(); // un solo uso
    expect(await checkPassword(prisma, 'ana@acme.cl', 'Clave-segura-1')).toEqual({ userId });
  });

  it('contraseña débil se rechaza', async () => {
    await expect(
      registerWithPassword(prisma, { name: 'A', email: 'a@acme.cl', password: 'corta' }),
    ).rejects.toThrow();
    await expect(
      registerWithPassword(prisma, { name: 'A', email: 'a@acme.cl', password: 'sololetrasaqui' }),
    ).rejects.toThrow();
  });

  it('registrarse con un correo ya confirmado no lo pisa: envía restablecimiento', async () => {
    const u = await prisma.user.create({
      data: {
        email: 'b@acme.cl',
        emailVerified: new Date(),
        passwordHash: await hashPassword('Original-1'),
      },
    });
    const intent = await registerWithPassword(prisma, {
      name: 'Intruso',
      email: 'b@acme.cl',
      password: 'Intrusa-clave-1',
    });
    expect(intent?.kind).toBe('reset');
    expect(await checkPassword(prisma, 'b@acme.cl', 'Original-1')).toEqual({ userId: u.id });
    expect(await checkPassword(prisma, 'b@acme.cl', 'Intrusa-clave-1')).toEqual({
      error: 'invalid',
    });
  });

  it('restablecer cambia la contraseña, confirma el correo y cierra sesiones', async () => {
    const u = await prisma.user.create({ data: { email: 'c@acme.cl' } });
    await prisma.session.create({
      data: { sessionToken: 'x', userId: u.id, expires: new Date(Date.now() + 1e6) },
    });
    expect(await requestPasswordReset(prisma, 'nadie@acme.cl')).toBeNull();
    const intent = await requestPasswordReset(prisma, 'c@acme.cl');
    expect(await resetPassword(prisma, intent!.token, 'Nueva-clave-1')).toBe(u.id);
    expect(await resetPassword(prisma, intent!.token, 'Nueva-clave-2')).toBeNull();
    expect(await prisma.session.count({ where: { userId: u.id } })).toBe(0);
    expect(await checkPassword(prisma, 'c@acme.cl', 'Nueva-clave-1')).toEqual({ userId: u.id });
  });
});

describe('acceso por dominio y administrador de plataforma', () => {
  beforeEach(() => resetDatabase(prisma));

  it('solo entran dominios habilitados, miembros, invitados y administradores', async () => {
    delete process.env.AUTH_OPEN_REGISTRATION;
    process.env.PLATFORM_ADMIN_EMAILS = 'jefe@panoptes.test';
    const { org, admin } = await adminWithOrg(['acme.cl']);
    expect(await isEmailAllowed(prisma, 'pepe@acme.cl')).toBe(true);
    expect(await isEmailAllowed(prisma, 'PEPE@ACME.CL')).toBe(true);
    expect(await isEmailAllowed(prisma, 'pepe@otra.cl')).toBe(false);
    expect(await isEmailAllowed(prisma, 'pepe@sub.acme.cl')).toBe(false);
    expect(await isEmailAllowed(prisma, 'jefe@panoptes.test')).toBe(true);
    expect(await isEmailAllowed(prisma, admin.email)).toBe(true);
    await prisma.invitation.create({
      data: {
        organizationId: org.id,
        email: 'externo@gmail.com',
        role: 'auditor',
        tokenHash: 'h',
        invitedById: admin.id,
        expiresAt: new Date(Date.now() + 1e7),
      },
    });
    expect(await isEmailAllowed(prisma, 'externo@gmail.com')).toBe(true);
    process.env.AUTH_OPEN_REGISTRATION = 'true';
    expect(await isEmailAllowed(prisma, 'pepe@otra.cl')).toBe(true);
  });

  it('quien entra con un dominio habilitado se une con el rol inicial', async () => {
    const { org, admin } = await adminWithOrg(['acme.cl']);
    await setOrganizationAccess(prisma, admin, org.id, {
      allowedDomains: '@Acme.cl, acme.com',
      domainRole: 'editor',
    });
    // La primera persona del dominio queda como propietaria (el admin de plataforma no cuenta).
    const first = await prisma.user.create({ data: { email: 'jefa@acme.cl' } });
    expect(await joinOrganizationsByDomain(prisma, first)).toBe(1);
    expect((await listUserOrganizations(prisma, first.id))[0]?.role).toBe('owner');
    // Las siguientes, con el rol inicial.
    const user = await prisma.user.create({ data: { email: 'luz@acme.com' } });
    expect(await joinOrganizationsByDomain(prisma, user)).toBe(1);
    expect(await joinOrganizationsByDomain(prisma, user)).toBe(0);
    const orgs = await listUserOrganizations(prisma, user.id);
    expect(orgs.map((o) => [o.name, o.role])).toEqual([['Acme', 'editor']]);
    const fresh = await prisma.organization.findUniqueOrThrow({ where: { id: org.id } });
    expect(fresh.allowedDomains).toEqual(['acme.cl', 'acme.com']);
    // Un miembro deshabilitado no vuelve a entrar por dominio.
    await prisma.membership.updateMany({
      where: { userId: user.id },
      data: { status: 'disabled' },
    });
    expect(await joinOrganizationsByDomain(prisma, user)).toBe(0);
  });

  it('solo el administrador de plataforma cambia dominios y entra a cualquier organización', async () => {
    const { org } = await adminWithOrg();
    const other = await prisma.user.create({ data: { email: 'x@otra.cl' } });
    const plain = { ...other, isPlatformAdmin: false };
    await expect(
      setOrganizationAccess(prisma, plain, org.id, {
        allowedDomains: 'otra.cl',
        domainRole: 'viewer',
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(enterOrganizationAsPlatformAdmin(prisma, plain, org.id)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      setOrganizationAccess(prisma, { id: 'a', isPlatformAdmin: true }, org.id, {
        allowedDomains: 'no es dominio',
        domainRole: 'viewer',
      }),
    ).rejects.toThrow();

    process.env.PLATFORM_ADMIN_EMAILS = 'x@otra.cl';
    expect(await syncPlatformAdmin(prisma, other)).toBe(true);
    const admin2 = { ...other, isPlatformAdmin: true };
    const m = await enterOrganizationAsPlatformAdmin(prisma, admin2, org.id);
    expect(m.role).toBe('owner');
    const log = await prisma.auditLog.findFirst({
      where: { organizationId: org.id, action: 'platform_admin.entered' },
    });
    expect(log?.actorUserId).toBe(other.id);
  });
});
