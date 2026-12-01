import { createTask } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext('sgsi:write', async (req, ctx) => ({
  task: await createTask(ctx, await readJson(req)),
}));
