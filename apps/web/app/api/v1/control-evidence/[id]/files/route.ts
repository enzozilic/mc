import { addControlEvidenceFile } from '@atalaya/core';
import { withContext } from '@/lib/api';
import { readUploadForm, storeUpload } from '@/lib/storage';

/** Capturas (PNG/JPG) o archivos (PDF, Office); tipo detectado por contenido. */
export const POST = withContext<{ id: string }>(
  'sgsi:write',
  async (req, ctx, { id }) => {
    const stored = await storeUpload(ctx.organization.id, await readUploadForm(req));
    const f = await addControlEvidenceFile(ctx, id, stored);
    return { file: { id: f.id, fileName: f.fileName } };
  },
  { limit: 60 },
);
