import 'server-only';
import Redis from 'ioredis';
import { env } from './env';

let client: Redis | null = null;
function redis() {
  client ??= new Redis(env.redisUrl, { maxRetriesPerRequest: 1, connectTimeout: 2000 });
  client.on('error', () => undefined); // los fallos se gestionan en rateLimit (fail-open)
  return client;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Ventana deslizante con un sorted set por clave. Si Redis no responde se permite
 * la petición (fail-open) y se registra el error: la disponibilidad del login
 * no debe depender de Redis.
 */
export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const now = Date.now();
  const k = `rl:${key}`;
  try {
    const res = await redis()
      .multi()
      .zremrangebyscore(k, 0, now - windowSeconds * 1000)
      .zadd(k, now, `${now}-${Math.random()}`)
      .zcard(k)
      .pexpire(k, windowSeconds * 1000)
      .exec();
    const count = Number(res?.[2]?.[1] ?? 0);
    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      retryAfterSeconds: windowSeconds,
    };
  } catch (err) {
    console.warn(
      '[rate-limit] Redis no disponible, se permite la petición:',
      (err as Error).message,
    );
    return { allowed: true, remaining: limit, retryAfterSeconds: 0 };
  }
}
