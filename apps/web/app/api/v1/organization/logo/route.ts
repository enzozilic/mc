import { getLogoFile, setCompanyLogo } from '@atalaya/core';
import { jsonError, withContext } from '@/lib/api';
import { readStoredFile, readUploadForm, storeUpload } from '@/lib/storage';

export const POST = withContext(
  'organization:update',
  async (req, ctx) => {
    const stored = await storeUpload(ctx.organization.id, await readUploadForm(req));
    await setCompanyLogo(ctx, stored);
    return { ok: true };
  },
  { limit: 10 },
);

export const GET = withContext('organization:read', async (_req, ctx) => {
  const file = await getLogoFile(ctx);
  if (!file) return jsonError(404, 'not_found');
  return new Response(await readStoredFile(file.storageKey), {
    headers: {
      'Content-Type': file.mimeType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=300',
    },
  });
});
