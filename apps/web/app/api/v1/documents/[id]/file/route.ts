import { DomainError, getDocument } from '@atalaya/core';
import { withContext } from '@/lib/api';
import { readStoredFile } from '@/lib/storage';

/** Descarga una versión (por defecto la actual) del documento. */
export const GET = withContext<{ id: string }>('sgsi:read', async (req, ctx, { id }) => {
  const doc = await getDocument(ctx, id);
  const versionId = new URL(req.url).searchParams.get('version') ?? doc.currentVersionId;
  const v = doc.versions.find((x) => x.id === versionId);
  if (!v) throw new DomainError('not_found');
  const body = await readStoredFile(v.file.storageKey);
  return new Response(body, {
    headers: {
      'Content-Type': v.file.mimeType,
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(v.file.fileName)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
});
