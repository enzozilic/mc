import { createPerson } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext('sgsi:write', async (req, ctx) => ({
  person: await createPerson(ctx, await readJson(req)),
}));
