'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AuthError } from 'next-auth';
import { z } from 'zod';
import {
  checkPassword,
  confirmEmail,
  isEmailAllowed,
  registerWithPassword,
  requestPasswordReset,
  resendVerification,
  resetPassword,
  SESSION_MAX_AGE_S,
  createUserSession,
  syncPlatformAdmin,
  type MailIntent,
} from '@atalaya/core';
import { getSystemPrisma } from '@atalaya/db/unsafe';
import { createMailProvider, passwordResetEmail, verifyEmailEmail } from '@atalaya/email';
import { signIn } from '@/auth';
import { clientIp } from '@/lib/client-ip';
import { env } from '@/lib/env';
import { rateLimit } from '@/lib/rate-limit';
import { safeCallbackUrl } from '@/lib/safe-redirect';

const emailField = z.email().trim().toLowerCase();

/** Límite por IP y por correo; redirige con error si se excede. */
async function limit(kind: string, email: string, back: string) {
  const ip = clientIp(await headers());
  const [byIp, byEmail] = await Promise.all([
    rateLimit(`${kind}:ip:${ip}`, 20, 15 * 60),
    rateLimit(`${kind}:email:${email}`, 5, 15 * 60),
  ]);
  if (!byIp.allowed || !byEmail.allowed) redirect(`${back}?error=rate_limited`);
}

async function sendMail(intent: MailIntent) {
  if (!intent) return;
  const path = intent.kind === 'verify' ? '/verify-email' : '/reset-password';
  const url = `${env.appUrl}${path}?token=${encodeURIComponent(intent.token)}`;
  const msg =
    intent.kind === 'verify'
      ? verifyEmailEmail({ appName: env.appName, to: intent.email, url })
      : passwordResetEmail({ appName: env.appName, to: intent.email, url });
  await createMailProvider().send(msg);
}

/** Abre una sesión de base de datos (misma cookie que usa Auth.js). */
async function startSession(userId: string) {
  const { sessionToken, expires } = await createUserSession(getSystemPrisma(), userId);
  const secure = env.appUrl.startsWith('https://');
  (await cookies()).set(
    secure ? '__Secure-authjs.session-token' : 'authjs.session-token',
    sessionToken,
    {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure,
      expires,
      maxAge: SESSION_MAX_AGE_S,
    },
  );
}

export async function signInWithPassword(formData: FormData) {
  const callbackUrl = safeCallbackUrl(formData.get('callbackUrl'));
  const email = emailField.safeParse(formData.get('email'));
  const password = String(formData.get('password') ?? '');
  const back = `/login?callbackUrl=${encodeURIComponent(callbackUrl)}&`;
  if (!email.success || !password) redirect(`${back}error=invalid_credentials`);
  await limit('login', email.data, '/login');
  const prisma = getSystemPrisma();
  const res = await checkPassword(prisma, email.data, password);
  if ('error' in res)
    redirect(
      res.error === 'unverified'
        ? `/verify-email?pending=1&email=${encodeURIComponent(email.data)}`
        : `${back}error=invalid_credentials`,
    );
  if (!(await isEmailAllowed(prisma, email.data))) redirect(`${back}error=access_denied`);
  await syncPlatformAdmin(prisma, { id: res.userId, email: email.data });
  await startSession(res.userId);
  redirect(callbackUrl);
}

export async function registerAction(formData: FormData) {
  const raw = {
    name: formData.get('name'),
    email: formData.get('email'),
    password: formData.get('password'),
  };
  const email = emailField.safeParse(raw.email);
  if (!email.success) redirect('/signup?error=invalid_email');
  if (String(raw.password ?? '') !== String(formData.get('confirm') ?? ''))
    redirect('/signup?error=password_mismatch');
  await limit('signup', email.data, '/signup');
  const prisma = getSystemPrisma();
  if (!(await isEmailAllowed(prisma, email.data))) redirect('/signup?error=access_denied');
  let intent: MailIntent;
  try {
    intent = await registerWithPassword(prisma, raw);
  } catch (e) {
    if (e instanceof z.ZodError) redirect('/signup?error=weak_password');
    throw e;
  }
  await sendMail(intent);
  redirect(`/verify-email?pending=1&email=${encodeURIComponent(email.data)}`);
}

export async function resendVerificationAction(formData: FormData) {
  const email = emailField.safeParse(formData.get('email'));
  if (!email.success) redirect('/login');
  await limit('verify', email.data, '/verify-email');
  await sendMail(await resendVerification(getSystemPrisma(), email.data));
  redirect(`/verify-email?pending=1&sent=1&email=${encodeURIComponent(email.data)}`);
}

export async function confirmEmailAction(formData: FormData) {
  const token = String(formData.get('token') ?? '');
  const userId = token ? await confirmEmail(getSystemPrisma(), token) : null;
  if (!userId) redirect('/verify-email?error=invalid_token');
  await startSession(userId);
  redirect('/');
}

export async function forgotPasswordAction(formData: FormData) {
  const email = emailField.safeParse(formData.get('email'));
  if (!email.success) redirect('/forgot-password?error=invalid_email');
  await limit('reset', email.data, '/forgot-password');
  // Mismo mensaje exista o no la cuenta.
  await sendMail(await requestPasswordReset(getSystemPrisma(), email.data));
  redirect('/forgot-password?sent=1');
}

export async function resetPasswordAction(formData: FormData) {
  const token = String(formData.get('token') ?? '');
  const password = String(formData.get('password') ?? '');
  const back = `/reset-password?token=${encodeURIComponent(token)}&`;
  if (password !== String(formData.get('confirm') ?? ''))
    redirect(`${back}error=password_mismatch`);
  let userId: string | null;
  try {
    userId = await resetPassword(getSystemPrisma(), token, password);
  } catch (e) {
    if (e instanceof z.ZodError) redirect(`${back}error=weak_password`);
    throw e;
  }
  if (!userId) redirect('/forgot-password?error=invalid_token');
  await startSession(userId);
  redirect('/');
}

export async function requestMagicLink(formData: FormData) {
  const parsed = z.object({ email: emailField, callbackUrl: z.string().optional() }).safeParse({
    email: formData.get('email'),
    callbackUrl: formData.get('callbackUrl') ?? undefined,
  });
  if (!parsed.success) redirect('/login/link?error=default');
  const { email } = parsed.data;
  const callbackUrl = safeCallbackUrl(parsed.data.callbackUrl);
  await limit('login', email, '/login/link');
  try {
    await signIn('email', { email, redirectTo: callbackUrl });
  } catch (err) {
    if (err instanceof AuthError) redirect('/login/link?error=default');
    throw err; // redirect interno de Next (incluye el de acceso denegado)
  }
}

export async function signInWithGoogle(formData: FormData) {
  await signIn('google', { redirectTo: safeCallbackUrl(formData.get('callbackUrl')) });
}

export async function signInWithMicrosoft(formData: FormData) {
  await signIn('microsoft', { redirectTo: safeCallbackUrl(formData.get('callbackUrl')) });
}
