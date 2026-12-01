import { deleteTask, setTaskStatus, updateTask } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const PATCH = withContext<{ id: string }>('sgsi:write', async (req, ctx, { id }) => {
  const body = (await readJson(req)) as Record<string, unknown>;
  const task =
    'status' in body ? await setTaskStatus(ctx, id, body) : await updateTask(ctx, id, body);
  return { task: { id: task.id, status: task.status } };
});

export const DELETE = withContext<{ id: string }>('sgsi:write', async (_req, ctx, { id }) => {
  await deleteTask(ctx, id);
  return { ok: true };
});
