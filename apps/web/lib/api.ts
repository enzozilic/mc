import 'server-only';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import {
  DomainError,
  requirePermission,
  type Permission,
  type RequestContext,
} from '@atalaya/core';
import { TenantViolationError } from '@atalaya/db';
import { getApiContext } from './context';
import { isCrossSiteRequest } from './csrf';
import { env } from './env';
import { rateLimit } from './rate-limit';
import { routeBucket } from './route-bucket';

export function jsonError(status: number, code: string, details?: unknown) {
  return NextResponse.json({ error: { code, details } }, { status });
}

export function toErrorResponse(err: unknown) {
  if (err instanceof DomainError)
    return jsonError(err.status, err.message === err.code ? err.code : err.message, err.details);
  if (err instanceof ZodError) return jsonError(422, 'validation', err.issues);
  if (err instanceof TenantViolationError) return jsonError(403, 'forbidden');
  console.error('[api] error no controlado', err);
  return jsonError(500, 'internal_error');
}

type Handler<P> = (req: Request, ctx: RequestContext, params: P) => Promise<Response | unknown>;

/**
 * Envoltorio de route handlers: sesión + organización + permiso + límite de tasa
 * + traducción de errores a JSON.
 */
export function withContext<P = Record<string, string>>(
  permission: Permission,
  handler: Handler<P>,
  opts: { limit?: number; windowSeconds?: number } = {},
) {
  return async (req: Request, route: { params: Promise<P> }) => {
    try {
      if (isCrossSiteRequest(req, env.appUrl)) return jsonError(403, 'cross_site_request');
      const ctx = await getApiContext();
      requirePermission(ctx, permission);
      if (req.method !== 'GET') {
        // Límite general por usuario y, si la ruta lo pide, uno propio más estricto
        // (bucket separado: no debe agotarse por llamadas a otras rutas).
        const general = await rateLimit(`api:${ctx.user.id}`, 60, 60);
        if (!general.allowed) return jsonError(429, 'rate_limited');
        if (opts.limit !== undefined) {
          const route = routeBucket(req);
          const own = await rateLimit(
            `api:${ctx.user.id}:${route}`,
            opts.limit,
            opts.windowSeconds ?? 60,
          );
          if (!own.allowed) return jsonError(429, 'rate_limited');
        }
      }
      const result = await handler(req, ctx, await route.params);
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
    } catch (err) {
      return toErrorResponse(err);
    }
  };
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new DomainError('validation', 'invalid_json');
  }
}

export { readJsonLimited } from './read-json';
