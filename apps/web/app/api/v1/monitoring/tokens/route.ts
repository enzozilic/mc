import { createIngestToken } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

/** El token en claro solo viaja en esta respuesta. */
export const POST = withContext(
  'monitoring:manage',
  async (req, ctx) => createIngestToken(ctx, await readJson(req)),
  {
    limit: 10,
  },
);
