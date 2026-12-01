import 'server-only';
import { authenticateIngestToken } from '@atalaya/core';
import { getSystemPrisma } from '@atalaya/db/unsafe';
import { jsonError } from './api';
import { rateLimit } from './rate-limit';

/**
 * Autenticación de la API de ingesta (agentes, MDM, SIEM): `Authorization: Bearer atl_…`.
 * Sin sesión ni cookies; el token determina la organización. Límite por token.
 */
export async function withIngestToken(
  req: Request,
  kind: 'devices' | 'incidents',
  handler: (organizationId: string) => Promise<Response>,
) {
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!token) return jsonError(401, 'unauthenticated');
  const auth = await authenticateIngestToken(getSystemPrisma(), token, kind);
  if (!auth) return jsonError(401, 'invalid_token');
  const rl = await rateLimit(`ingest:${auth.tokenId}`, 120, 60);
  if (!rl.allowed) return jsonError(429, 'rate_limited');
  // Rechazo temprano por cabecera; el tope real se aplica al leer (readJsonLimited).
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > 1024 * 1024) return jsonError(413, 'payload_too_large');
  return handler(auth.organizationId);
}
