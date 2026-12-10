'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { setOrganizationAccess } from '@atalaya/core';
import { getSystemPrisma } from '@atalaya/db/unsafe';
import { getSessionUser } from '@/lib/context';
import { enterOrganization } from '@/lib/org-switch';

export interface AccessState {
  ok?: boolean;
  error?: string;
}

async function requireAdmin() {
  const user = await getSessionUser();
  if (!user?.isPlatformAdmin) redirect('/');
  return user;
}

export async function saveAccessAction(
  _prev: AccessState,
  formData: FormData,
): Promise<AccessState> {
  const user = await requireAdmin();
  try {
    await setOrganizationAccess(getSystemPrisma(), user, String(formData.get('organizationId')), {
      allowedDomains: formData.get('allowedDomains') ?? '',
      domainRole: formData.get('domainRole'),
    });
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0]?.message ?? 'Datos inválidos' };
    throw e;
  }
  revalidatePath('/admin');
  return { ok: true };
}

export async function enterOrganizationAction(formData: FormData) {
  const user = await requireAdmin();
  await enterOrganization(user, String(formData.get('organizationId')));
  redirect('/command-center');
}
