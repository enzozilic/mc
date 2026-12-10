/**
 * Inicio de sesión con correo y contraseña (junto a Google, Microsoft y enlace mágico).
 * Las tablas de Auth.js no son de tenant: estas funciones usan el cliente de sistema.
 *
 * - Contraseñas con scrypt (N=2^15) y sal por usuario; comparación en tiempo constante.
 * - El registro exige confirmar el correo antes de entrar (evita cuentas "preocupadas"
 *   con correos ajenos que luego se vincularían a Google).
 * - Los tokens de confirmación y de restablecimiento se guardan solo como hash.
 * - Las respuestas no revelan si un correo existe.
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { SystemPrisma } from '@atalaya/db/unsafe';
import { generateToken, hashToken } from '../lib/tokens';

const scrypt = promisify(scryptCb) as (
  pw: string,
  salt: Buffer,
  len: number,
  opts: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

const N = 2 ** 15;
const KEYLEN = 64;
const opts = { N, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export const PASSWORD_MIN = 10;
export const SESSION_MAX_AGE_S = 30 * 24 * 60 * 60;
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, `Usa al menos ${PASSWORD_MIN} caracteres`)
  .max(200)
  .refine((p) => /[A-Za-zÀ-ÿ]/.test(p) && /[^A-Za-zÀ-ÿ]/.test(p), {
    message: 'Combina letras con números o símbolos',
  });

export const emailSchema = z.email().trim().toLowerCase();

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: emailSchema,
  password: passwordSchema,
});

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEYLEN, opts);
  return `scrypt$${N}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, n, saltB64, keyB64] = stored.split('$');
  if (alg !== 'scrypt' || !n || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, 'base64');
  const key = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, {
    ...opts,
    N: Number(n),
  });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

// Hash fijo para gastar el mismo tiempo cuando el correo no existe.
let dummyHash: Promise<string> | null = null;
const dummy = () => (dummyHash ??= hashPassword('contraseña-de-relleno-1'));

const verifyId = (email: string) => `verify:${email}`;
const resetId = (email: string) => `reset:${email}`;

async function issueToken(prisma: SystemPrisma, identifier: string, ttlMs: number) {
  const token = generateToken();
  await prisma.verificationToken.deleteMany({ where: { identifier } });
  await prisma.verificationToken.create({
    data: { identifier, token: hashToken(token), expires: new Date(Date.now() + ttlMs) },
  });
  return token;
}

/** Consume un token (una sola vez). Devuelve el correo o null si no existe o venció. */
async function consumeToken(prisma: SystemPrisma, prefix: 'verify' | 'reset', token: string) {
  const row = await prisma.verificationToken.findFirst({
    where: { token: hashToken(token), identifier: { startsWith: `${prefix}:` } },
  });
  if (!row) return null;
  await prisma.verificationToken.deleteMany({
    where: { identifier: row.identifier, token: row.token },
  });
  if (row.expires < new Date()) return null;
  return row.identifier.slice(prefix.length + 1);
}

export type MailIntent =
  | { kind: 'verify'; email: string; token: string }
  | { kind: 'reset'; email: string; token: string }
  | null;

/**
 * Crea la cuenta y pide confirmar el correo. Si el correo ya existe, no lo revela:
 * envía un enlace para restablecer la contraseña (el dueño real puede entrar).
 */
export async function registerWithPassword(
  prisma: SystemPrisma,
  raw: unknown,
): Promise<MailIntent> {
  const { name, email, password } = registerSchema.parse(raw);
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing?.emailVerified) {
    return { kind: 'reset', email, token: await issueToken(prisma, resetId(email), RESET_TTL_MS) };
  }
  const passwordHash = await hashPassword(password);
  if (existing) {
    await prisma.user.update({ where: { id: existing.id }, data: { name, passwordHash } });
  } else {
    await prisma.user.create({ data: { email, name, passwordHash } });
  }
  return { kind: 'verify', email, token: await issueToken(prisma, verifyId(email), VERIFY_TTL_MS) };
}

/** Confirma el correo. Devuelve el id del usuario o null. */
export async function confirmEmail(prisma: SystemPrisma, token: string) {
  const email = await consumeToken(prisma, 'verify', token);
  if (!email) return null;
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return null;
  if (!user.emailVerified)
    await prisma.user.update({ where: { id: user.id }, data: { emailVerified: new Date() } });
  return user.id;
}

/**
 * Comprueba correo y contraseña. Devuelve `{ userId }`, `{ error: 'unverified' }` (contraseña
 * correcta pero correo sin confirmar) o `{ error: 'invalid' }`.
 */
export async function checkPassword(
  prisma: SystemPrisma,
  rawEmail: string,
  password: string,
): Promise<{ userId: string } | { error: 'invalid' | 'unverified' }> {
  const email = emailSchema.safeParse(rawEmail);
  const user = email.success
    ? await prisma.user.findUnique({
        where: { email: email.data },
        select: { id: true, passwordHash: true, emailVerified: true },
      })
    : null;
  const ok = await verifyPassword(password.slice(0, 200), user?.passwordHash ?? (await dummy()));
  if (!user?.passwordHash || !ok) return { error: 'invalid' };
  if (!user.emailVerified) return { error: 'unverified' };
  return { userId: user.id };
}

/** Reenvía la confirmación si la cuenta sigue sin confirmar (no revela nada). */
export async function resendVerification(
  prisma: SystemPrisma,
  rawEmail: string,
): Promise<MailIntent> {
  const email = emailSchema.safeParse(rawEmail);
  if (!email.success) return null;
  const user = await prisma.user.findUnique({ where: { email: email.data } });
  if (!user || user.emailVerified || !user.passwordHash) return null;
  return {
    kind: 'verify',
    email: email.data,
    token: await issueToken(prisma, verifyId(email.data), VERIFY_TTL_MS),
  };
}

/** Pide restablecer la contraseña. Solo genera correo si la cuenta existe. */
export async function requestPasswordReset(
  prisma: SystemPrisma,
  rawEmail: string,
): Promise<MailIntent> {
  const email = emailSchema.safeParse(rawEmail);
  if (!email.success) return null;
  const user = await prisma.user.findUnique({ where: { email: email.data } });
  if (!user) return null;
  return {
    kind: 'reset',
    email: email.data,
    token: await issueToken(prisma, resetId(email.data), RESET_TTL_MS),
  };
}

/**
 * Fija una contraseña nueva con un token de restablecimiento. Confirma el correo (el
 * usuario demostró controlarlo) y cierra todas las sesiones abiertas.
 */
export async function resetPassword(prisma: SystemPrisma, token: string, rawPassword: string) {
  const password = passwordSchema.parse(rawPassword);
  const email = await consumeToken(prisma, 'reset', token);
  if (!email) return null;
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return null;
  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await hashPassword(password),
        emailVerified: user.emailVerified ?? new Date(),
      },
    }),
    prisma.session.deleteMany({ where: { userId: user.id } }),
  ]);
  return user.id;
}

/** Crea una sesión de base de datos compatible con Auth.js (estrategia `database`). */
export async function createUserSession(prisma: SystemPrisma, userId: string) {
  const sessionToken = generateToken();
  const expires = new Date(Date.now() + SESSION_MAX_AGE_S * 1000);
  await prisma.session.create({ data: { sessionToken, userId, expires } });
  return { sessionToken, expires };
}
