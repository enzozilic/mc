import { buildAuditPackage } from '@atalaya/core';
import { withContext } from '@/lib/api';
import { readStoredFile } from '@/lib/storage';

async function readAll(storageKey: string): Promise<Uint8Array> {
  const stream = await readStoredFile(storageKey);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Paquete ZIP de auditoría (índice por control + documentos vigentes). */
export const POST = withContext(
  'audit:export',
  async (_req, ctx) => {
    const zip = await buildAuditPackage(ctx, readAll);
    const date = new Date().toISOString().slice(0, 10);
    return new Response(Buffer.from(zip), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="auditoria-${ctx.organization.slug}-${date}.zip"`,
        'Cache-Control': 'private, no-store',
      },
    });
  },
  { limit: 5, windowSeconds: 300 },
);
