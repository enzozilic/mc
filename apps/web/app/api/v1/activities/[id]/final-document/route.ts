import { uploadFinalDocument } from '@atalaya/core';
import { withContext } from '@/lib/api';
import { readUploadForm, storeUpload } from '@/lib/storage';

export const POST = withContext<{ id: string }>(
  'sgsi:write',
  async (req, ctx, { id }) => {
    const stored = await storeUpload(ctx.organization.id, await readUploadForm(req));
    const r = await uploadFinalDocument(ctx, id, stored);
    return { documentId: r.documentId, version: r.version.versionLabel };
  },
  { limit: 20 },
);
