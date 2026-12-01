import { removeDevice, setDeviceOwner } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const DELETE = withContext<{ id: string }>(
  'monitoring:manage',
  async (_req, ctx, { id }) => {
    await removeDevice(ctx, id);
    return { ok: true };
  },
);

export const PATCH = withContext<{ id: string }>('monitoring:manage', async (req, ctx, { id }) => {
  const d = await setDeviceOwner(ctx, id, await readJson(req));
  return { device: { id: d.id, personId: d.personId } };
});
