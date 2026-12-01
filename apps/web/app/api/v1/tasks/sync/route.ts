import { syncAutomatedTasks } from '@atalaya/core';
import { withContext } from '@/lib/api';

/** Fuerza la sincronización de tareas automáticas (normalmente la hace el worker). */
export const POST = withContext(
  'sgsi:write',
  async (_req, ctx) => syncAutomatedTasks(ctx.db, ctx.organization.id),
  {
    limit: 6,
  },
);
