'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AuthError } from 'next-auth';
import { z } from 'zod';
import { signIn } from '@/auth';
import { rateLimit } from '@/lib/rate-limit';
import { safeCallbackUrl } from '@/lib/safe-redirect';

const schema = z.object({
  email: z.email().trim().toLowerCase(),
  callbackUrl: z.string().optional(),
});

export async function requestMagicLink(formData: FormData) {
  const parsed = schema.safeParse({
    email: formData.get('email'),
    callbackUrl: formData.get('callbackUrl') ?? undefined,
  });
  if (!parsed.success) redirect('/login?error=default');
  const { email } = parsed.data;
  const callbackUrl = safeCallbackUrl(parsed.data.callbackUrl);

  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  const [byIp, byEmail] = await Promise.all([
    rateLimit(`login:ip:${ip}`, 20, 15 * 60),
    rateLimit(`login:email:${email}`, 5, 15 * 60),
  ]);
  if (!byIp.allowed || !byEmail.allowed) redirect('/login?error=rate_limited');

  try {
    await signIn('email', { email, redirectTo: callbackUrl });
  } catch (err) {
    if (err instanceof AuthError) redirect('/login?error=default');
    throw err; // redirect interno de Next
  }
}

export async function signInWithGoogle(formData: FormData) {
  await signIn('google', { redirectTo: safeCallbackUrl(formData.get('callbackUrl')) });
}
