import { uploadDocumentVersion } from '@atalaya/core';
import { withContext } from '@/lib/api';
import { readUploadForm, storeUpload } from '@/lib/storage';

export const POST = withContext<{ id: string }>(
  'sgsi:write',
  async (req, ctx, { id }) => {
    const stored = await storeUpload(ctx.organization.id, await readUploadForm(req));
    const major = new URL(req.url).searchParams.get('major') === '1';
    const r = await uploadDocumentVersion(ctx, id, stored, { major });
    return { version: r.version.versionLabel, status: r.document.status };
  },
  { limit: 20 },
);
