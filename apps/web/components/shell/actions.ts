'use server';

import { redirect } from 'next/navigation';
import { signOut } from '@/auth';
import { getSessionUser } from '@/lib/context';
import { switchOrganization } from '@/lib/org-switch';

export async function signOutAction() {
  await signOut({ redirectTo: '/login' });
}

export async function switchOrganizationAction(organizationId: string) {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  await switchOrganization(user.id, organizationId);
  redirect('/');
}
