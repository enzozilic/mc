import { z } from 'zod';
import { compareMatrix } from '@atalaya/core';
import { withContext } from '@/lib/api';

const q = z.object({
  from: z.coerce.number().int().min(1),
  to: z.coerce.number().int().min(1).optional(),
});

/** Diferencias entre la versión `from` y `to` (o el estado actual). */
export const GET = withContext<{ matrix: string }>('sgsi:read', async (req, ctx, { matrix }) => {
  const sp = new URL(req.url).searchParams;
  const { from, to } = q.parse({ from: sp.get('from'), to: sp.get('to') ?? undefined });
  return compareMatrix(ctx, matrix, from, to);
});
