import { createShareLink } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';
import { env } from '@/lib/env';

/** El token solo viaja en esta respuesta, dentro de la URL completa. */
export const POST = withContext(
  'trustReport:share',
  async (req, ctx) => {
    const l = await createShareLink(ctx, await readJson(req));
    return {
      id: l.id,
      expiresAt: l.expiresAt,
      url: `${env.appUrl.replace(/\/$/, '')}/trust/${l.slug}?t=${l.token}`,
    };
  },
  { limit: 20 },
);
