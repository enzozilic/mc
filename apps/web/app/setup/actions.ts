'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createOrganization, createOrganizationSchema } from '@atalaya/core';
import { getSystemPrisma } from '@atalaya/db/unsafe';
import { getSessionUser } from '@/lib/context';
import { ORG_COOKIE } from '@/lib/session-cookies';

export interface SetupState {
  error?: string;
}

export async function createOrganizationAction(
  _prev: SetupState,
  formData: FormData,
): Promise<SetupState> {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const parsed = createOrganizationSchema.safeParse({
    name: formData.get('name'),
    timezone: formData.get('timezone'),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
  const { organization } = await createOrganization(getSystemPrisma(), user.id, parsed.data);
  (await cookies()).set(ORG_COOKIE, organization.id, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
  });
  redirect('/onboarding');
}
