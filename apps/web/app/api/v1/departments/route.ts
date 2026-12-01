import { createDepartment } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext('sgsi:write', async (req, ctx) => ({
  department: await createDepartment(ctx, await readJson(req)),
}));
