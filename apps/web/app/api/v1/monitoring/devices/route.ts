import { upsertDeviceManually } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext('monitoring:manage', async (req, ctx) =>
  upsertDeviceManually(ctx, await readJson(req)),
);
