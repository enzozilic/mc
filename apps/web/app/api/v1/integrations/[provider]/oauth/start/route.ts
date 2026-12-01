import { NextResponse } from 'next/server';
import { startOAuth } from '@atalaya/core';
import { withContext } from '@/lib/api';
import { env } from '@/lib/env';

const OAUTH_STATE_COOKIE = 'atl_oauth_state';

/** Redirige al inicio de sesión del proveedor; el state firmado va también en una cookie httpOnly. */
export const GET = withContext<{ provider: string }>(
  'integrations:manage',
  async (_req, ctx, { provider }) => {
    const { url, state } = await startOAuth(ctx, provider, env.appUrl);
    const res = NextResponse.redirect(url);
    res.cookies.set(OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      secure: env.appUrl.startsWith('https://'),
      sameSite: 'lax',
      path: '/api/v1/integrations',
      maxAge: 600,
    });
    return res;
  },
);
