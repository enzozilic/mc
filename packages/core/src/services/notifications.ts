/**
 * Fase 8: notificaciones in-app (campana) y preferencias de correo por usuario.
 * La creación la hace el worker a partir de eventos de dominio (`jobs.ts`).
 */
import { z } from 'zod';
import type { RequestContext } from '../context';
import { inSequence } from '../lib/sequence';

export const NOTIFICATION_TYPES = [
  'task.assigned',
  'incident.created',
  'document.expiring',
  'document.expired',
  'integration.failed',
  'comment.created',
  'trust.access_requested',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const EMAIL_PREFS_KEY = 'notifications.email';

export interface NotificationPayload {
  title: string;
  body?: string;
}

/** Notificaciones del usuario actual en la organización actual (más recientes primero). */
export async function listNotifications(ctx: RequestContext, opts: { limit?: number } = {}) {
  return ctx.db.run(async (tx) => {
    const [items, unread] = await inSequence([
      tx.notification.findMany({
        where: { userId: ctx.user.id },
        orderBy: { createdAt: 'desc' },
        take: Math.min(opts.limit ?? 30, 100),
      }),
      tx.notification.count({ where: { userId: ctx.user.id, readAt: null } }),
    ]);
    return {
      unread,
      items: items.map((n) => ({
        id: n.id,
        type: n.type as NotificationType,
        ...(n.payload as unknown as NotificationPayload),
        link: n.link,
        read: n.readAt !== null,
        createdAt: n.createdAt,
      })),
    };
  });
}

export async function unreadNotificationCount(ctx: RequestContext) {
  return ctx.db.run((tx) =>
    tx.notification.count({ where: { userId: ctx.user.id, readAt: null } }),
  );
}

export const markReadSchema = z.union([
  z.object({ all: z.literal(true) }),
  z.object({ ids: z.array(z.string().min(1)).min(1).max(100) }),
]);

/** Marca como leídas (solo las del propio usuario). */
export async function markNotificationsRead(ctx: RequestContext, raw: unknown) {
  const input = markReadSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const r = await tx.notification.updateMany({
      where: {
        userId: ctx.user.id,
        readAt: null,
        ...('ids' in input ? { id: { in: input.ids } } : {}),
      },
      data: { readAt: new Date() },
    });
    return { updated: r.count };
  });
}

export async function getEmailPreferences(ctx: RequestContext) {
  const row = await ctx.db.run((tx) =>
    tx.userPreference.findFirst({ where: { userId: ctx.user.id, key: EMAIL_PREFS_KEY } }),
  );
  const disabled = new Set(((row?.value ?? {}) as { disabled?: string[] }).disabled ?? []);
  return Object.fromEntries(NOTIFICATION_TYPES.map((t) => [t, !disabled.has(t)])) as Record<
    NotificationType,
    boolean
  >;
}

/** Tipos omitidos (p. ej. nuevos) quedan activados. */
export const emailPrefsSchema = z.object(
  Object.fromEntries(NOTIFICATION_TYPES.map((t) => [t, z.boolean().optional()])) as Record<
    NotificationType,
    z.ZodOptional<z.ZodBoolean>
  >,
);

/** Cada persona decide qué tipos le llegan por correo (in-app siempre llegan). */
export async function setEmailPreferences(ctx: RequestContext, raw: unknown) {
  const prefs = emailPrefsSchema.parse(raw);
  const disabled = NOTIFICATION_TYPES.filter((t) => prefs[t] === false);
  return ctx.db.run((tx) =>
    tx.userPreference.upsert({
      where: {
        organizationId_userId_key: {
          organizationId: ctx.organization.id,
          userId: ctx.user.id,
          key: EMAIL_PREFS_KEY,
        },
      },
      update: { value: { disabled } },
      create: {
        organizationId: ctx.organization.id,
        userId: ctx.user.id,
        key: EMAIL_PREFS_KEY,
        value: { disabled },
      },
    }),
  );
}
