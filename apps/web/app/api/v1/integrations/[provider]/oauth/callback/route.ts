import { NextResponse } from 'next/server';
import { completeOAuth, DomainError } from '@atalaya/core';
import { withContext } from '@/lib/api';
import { env } from '@/lib/env';

const COOKIE = 'atl_oauth_state';

/** Vuelve del proveedor: valida, guarda los tokens cifrados y regresa a Integraciones. */
export const GET = withContext<{ provider: string }>(
  'integrations:manage',
  async (req, ctx, { provider }) => {
    const q = new URL(req.url).searchParams;
    const cookieState =
      req.headers.get('cookie')?.match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`))?.[1] ?? null;
    const back = new URL('/settings/integrations', env.appUrl);
    try {
      await completeOAuth(
        ctx,
        provider,
        {
          code: q.get('code'),
          state: q.get('state'),
          cookieState: cookieState ? decodeURIComponent(cookieState) : null,
          error: q.get('error'),
        },
        env.appUrl,
      );
      back.searchParams.set('connected', provider);
    } catch (e) {
      back.searchParams.set('error', e instanceof DomainError ? e.message : 'internal_error');
      const cause =
        e instanceof DomainError ? (e.details as { cause?: string } | undefined)?.cause : undefined;
      if (cause) back.searchParams.set('cause', cause.slice(0, 120));
      back.searchParams.set('provider', provider);
    }
    const res = NextResponse.redirect(back);
    res.cookies.set(COOKIE, '', { path: '/api/v1/integrations', maxAge: 0 });
    return res;
  },
);
