import { getControlEvidenceFile, removeControlEvidenceFile } from '@atalaya/core';
import { withContext } from '@/lib/api';
import { readStoredFile } from '@/lib/storage';

/** Las imágenes se muestran en línea (miniaturas); el resto se descarga. */
export const GET = withContext<{ id: string; fileId: string }>(
  'audit:read',
  async (_req, ctx, { id, fileId }) => {
    const f = await getControlEvidenceFile(ctx, id, fileId);
    const inline = f.mimeType === 'image/png' || f.mimeType === 'image/jpeg';
    return new Response(await readStoredFile(f.storageKey), {
      headers: {
        'Content-Type': f.mimeType,
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.fileName)}`,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; sandbox",
        'Cache-Control': 'private, max-age=300',
      },
    });
  },
);

export const DELETE = withContext<{ id: string; fileId: string }>(
  'sgsi:write',
  async (_req, ctx, { id, fileId }) => {
    await removeControlEvidenceFile(ctx, id, fileId);
    return { ok: true };
  },
);
