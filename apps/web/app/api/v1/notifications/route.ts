import { listNotifications, markNotificationsRead } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const GET = withContext('organization:read', async (_req, ctx) =>
  listNotifications(ctx, { limit: 15 }),
);

export const PATCH = withContext('organization:read', async (req, ctx) =>
  markNotificationsRead(ctx, await readJson(req)),
);
