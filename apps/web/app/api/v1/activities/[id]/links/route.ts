import { addActivityLink } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => ({
  link: await addActivityLink(ctx, id, await readJson(req)),
}));
