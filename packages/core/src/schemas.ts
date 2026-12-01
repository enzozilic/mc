import { z } from 'zod';
import { ROLES } from './rbac';
import { isValidTimeZone } from './lib/dates';

export const roleSchema = z.enum(ROLES);

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2, 'Mínimo 2 caracteres').max(120),
  timezone: z.string().refine(isValidTimeZone, 'Zona horaria inválida'),
});

export const inviteMemberSchema = z.object({
  email: z.email('Correo inválido').trim().toLowerCase(),
  role: roleSchema,
  expiresAt: z.coerce.date().optional().nullable(),
});

export const changeRoleSchema = z.object({
  role: roleSchema,
  expiresAt: z.coerce.date().optional().nullable(),
});

export const memberStatusSchema = z.object({ status: z.enum(['active', 'disabled']) });

export const switchOrganizationSchema = z.object({ organizationId: z.string().min(1) });

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
