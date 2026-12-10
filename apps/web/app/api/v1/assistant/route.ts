import { jsonError, withContext } from '@/lib/api';
import { assistantConfig, buildSystemPrompt, chatSchema } from '@/lib/assistant';
import { env } from '@/lib/env';
import { readJsonLimited } from '@/lib/read-json';

/**
 * Asistente IA: valida la conversación, añade instrucciones y el resumen de la
 * organización, y reenvía al Worker de Cloudflare (Workers AI + AI Gateway). Devuelve
 * la respuesta en streaming como texto plano. El navegador nunca ve el secreto.
 */
export const POST = withContext(
  'search:use',
  async (req, ctx) => {
    const cfg = assistantConfig();
    if (!cfg.url || !cfg.secret) return jsonError(503, 'assistant_not_configured');
    const { messages } = chatSchema.parse(await readJsonLimited(req, 64_000));
    const system = await buildSystemPrompt(ctx, env.appName);

    let upstream: Response;
    try {
      upstream = await fetch(new URL('/chat', cfg.url), {
        method: 'POST',
        headers: {
          authorization: `Bearer ${cfg.secret}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ messages: [{ role: 'system', content: system }, ...messages] }),
        signal: AbortSignal.any([req.signal, AbortSignal.timeout(60_000)]),
      });
    } catch (err) {
      console.error('[assistant] no se pudo contactar al Worker', (err as Error).message);
      return jsonError(502, 'assistant_unavailable');
    }
    if (!upstream.ok || !upstream.body) {
      console.error('[assistant] el Worker respondió', upstream.status);
      return jsonError(502, 'assistant_unavailable');
    }
    return new Response(upstream.body, {
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  },
  { limit: 20, windowSeconds: 60 },
);
