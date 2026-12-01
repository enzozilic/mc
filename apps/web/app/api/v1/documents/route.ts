import { createDocument } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext('sgsi:write', async (req, ctx) => {
  const d = await createDocument(ctx, await readJson(req));
  return { document: { id: d.id } };
});
