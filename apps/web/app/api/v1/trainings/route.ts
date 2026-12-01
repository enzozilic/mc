import { createTraining } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext('sgsi:write', async (req, ctx) => {
  const t = await createTraining(ctx, await readJson(req));
  return { training: { id: t.id } };
});
