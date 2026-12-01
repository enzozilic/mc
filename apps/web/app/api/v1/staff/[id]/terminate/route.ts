import { terminatePerson } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => {
  const r = await terminatePerson(ctx, id, await readJson(req));
  return { pendingAccessGrants: r.pendingAccessGrants };
});
