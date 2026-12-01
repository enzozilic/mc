import { transitionActivity } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

// Permiso fino por transición dentro del servicio (revisar/aprobar/escribir).
export const POST = withContext<{ id: string }>('sgsi:read', async (req, ctx, { id }) => {
  const a = await transitionActivity(ctx, id, await readJson(req));
  return { activity: { id: a.id, state: a.state } };
});
