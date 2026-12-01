import { maintainDocument } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => {
  const d = await maintainDocument(ctx, id, await readJson(req));
  return { document: { id: d.id, status: d.status, expiresAt: d.expiresAt } };
});
