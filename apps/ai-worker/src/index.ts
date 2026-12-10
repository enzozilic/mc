/**
 * Worker del asistente: recibe la conversación desde el servidor de Panoptes (nunca
 * desde el navegador), la envía a Workers AI pasando por AI Gateway y devuelve la
 * respuesta en streaming como texto plano.
 *
 * Seguridad: exige `Authorization: Bearer <ASSISTANT_SECRET>`; sin secreto configurado
 * rechaza todo. El servidor de Panoptes es quien autentica al usuario, arma el contexto
 * de la organización y aplica los límites de uso.
 */

export interface Env {
  AI: Ai;
  ASSISTANT_SECRET?: string;
  MODEL: string;
  GATEWAY_ID: string;
  MAX_TOKENS: string;
  /** "true" activa el razonamiento de Gemma: mejores respuestas, pero tarda mucho más en empezar. */
  THINKING?: string;
}

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

const MAX_MESSAGES = 24;
const MAX_CHARS = 8000;

export function parseBody(raw: unknown): ChatMessage[] | null {
  if (!raw || typeof raw !== 'object') return null;
  const msgs = (raw as { messages?: unknown }).messages;
  if (!Array.isArray(msgs) || msgs.length === 0 || msgs.length > MAX_MESSAGES) return null;
  const out: ChatMessage[] = [];
  for (const m of msgs) {
    if (!m || typeof m !== 'object') return null;
    const { role, content } = m as Record<string, unknown>;
    if (role !== 'system' && role !== 'user' && role !== 'assistant') return null;
    if (typeof content !== 'string' || content.length === 0 || content.length > MAX_CHARS)
      return null;
    out.push({ role, content });
  }
  return out;
}

/** Comparación en tiempo constante del secreto compartido. */
export async function sameSecret(a: string, b: string) {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const x = new Uint8Array(ha);
  const y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}

/** Extrae el texto de un evento SSE de Workers AI (formato propio u OpenAI). */
export function deltaOf(data: string): string {
  if (!data || data === '[DONE]') return '';
  try {
    const j = JSON.parse(data) as {
      response?: string;
      choices?: { delta?: { content?: string } }[];
    };
    return j.response ?? j.choices?.[0]?.delta?.content ?? '';
  } catch {
    return '';
  }
}

/** Convierte el stream SSE del modelo en un stream de texto plano. */
export function sseToText(src: ReadableStream<Uint8Array>) {
  const dec = new TextDecoder();
  const enc = new TextEncoder();
  let buf = '';
  return src.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, ctl) {
        buf += dec.decode(chunk, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const text = deltaOf(line.slice(5).trim());
          if (text) ctl.enqueue(enc.encode(text));
        }
      },
      flush(ctl) {
        if (buf.startsWith('data:')) {
          const text = deltaOf(buf.slice(5).trim());
          if (text) ctl.enqueue(enc.encode(text));
        }
      },
    }),
  );
}

const json = (status: number, code: string) =>
  Response.json({ error: { code } }, { status, headers: { 'cache-control': 'no-store' } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/health') return Response.json({ ok: true });
    if (url.pathname !== '/chat') return json(404, 'not_found');
    if (req.method !== 'POST') return json(405, 'method_not_allowed');

    const auth = req.headers.get('authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!env.ASSISTANT_SECRET || !token || !(await sameSecret(token, env.ASSISTANT_SECRET)))
      return json(401, 'unauthorized');

    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      return json(400, 'invalid_json');
    }
    const messages = parseBody(raw);
    if (!messages) return json(422, 'validation');

    try {
      const stream = (await env.AI.run(
        env.MODEL as keyof AiModels,
        {
          messages,
          stream: true,
          max_completion_tokens: Number(env.MAX_TOKENS) || 1024,
          // Sin razonamiento la primera palabra llega en ~1 s en vez de decenas de segundos.
          chat_template_kwargs: { enable_thinking: env.THINKING === 'true' },
        } as never,
        {
          gateway: {
            id: env.GATEWAY_ID,
            // El metadato permite filtrar en los registros del gateway.
            metadata: { app: 'panoptes' },
          },
        },
      )) as unknown as ReadableStream<Uint8Array>;
      return new Response(sseToText(stream), {
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        },
      });
    } catch (err) {
      console.error('[assistant] fallo de Workers AI', (err as Error).message);
      return json(502, 'model_error');
    }
  },
};
