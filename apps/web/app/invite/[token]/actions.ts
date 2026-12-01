'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { acceptInvitation, DomainError } from '@atalaya/core';
import { getSystemPrisma } from '@atalaya/db/unsafe';
import { getSessionUser } from '@/lib/context';
import { ORG_COOKIE } from '@/lib/session-cookies';

export async function acceptInvitationAction(formData: FormData) {
  const token = String(formData.get('token') ?? '');
  const user = await getSessionUser();
  if (!user) redirect(`/login?callbackUrl=${encodeURIComponent(`/invite/${token}`)}`);
  try {
    const membership = await acceptInvitation(getSystemPrisma(), token, user);
    (await cookies()).set(ORG_COOKIE, membership.organizationId, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: process.env.NODE_ENV === 'production',
    });
  } catch (err) {
    if (err instanceof DomainError) redirect(`/invite/${token}?error=${err.code}`);
    throw err;
  }
  redirect('/');
}
