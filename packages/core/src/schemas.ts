import { z } from 'zod';
import { ROLES } from './rbac';
import { isValidTimeZone } from './lib/dates';

export const roleSchema = z.enum(ROLES);

/** Dominio de correo: "empresa.cl" (sin @, sin protocolo). Acepta "@empresa.cl" y lo normaliza. */
export const emailDomainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((d) => d.replace(/^@/, ''))
  .pipe(
    z
      .string()
      .regex(
        /^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
        'Dominio inválido',
      ),
  );

/** Lista de dominios desde texto ("a.cl, b.com" o con saltos de línea) o arreglo. */
export const emailDomainsSchema = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => (Array.isArray(v) ? v : v.split(/[\s,;]+/)).filter((d) => d.trim() !== ''))
  .pipe(z.array(emailDomainSchema).max(50))
  .transform((ds) => [...new Set(ds)]);

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2, 'Mínimo 2 caracteres').max(120),
  timezone: z.string().refine(isValidTimeZone, 'Zona horaria inválida'),
  allowedDomains: emailDomainsSchema.optional().default([]),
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

export type CreateOrganizationInput = z.input<typeof createOrganizationSchema>;
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
