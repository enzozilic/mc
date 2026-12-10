import { describe, expect, it } from 'vitest';
import worker, { deltaOf, parseBody, sameSecret, sseToText } from '../src/index';

const enc = new TextEncoder();
const stream = (parts: string[]) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      parts.forEach((p) => c.enqueue(enc.encode(p)));
      c.close();
    },
  });

describe('worker del asistente', () => {
  it('valida la conversación', () => {
    expect(parseBody({ messages: [{ role: 'user', content: 'hola' }] })).toHaveLength(1);
    expect(parseBody({ messages: [] })).toBeNull();
    expect(parseBody({ messages: [{ role: 'tool', content: 'x' }] })).toBeNull();
    expect(parseBody({ messages: [{ role: 'user', content: 'x'.repeat(9000) }] })).toBeNull();
  });

  it('compara secretos', async () => {
    expect(await sameSecret('abc', 'abc')).toBe(true);
    expect(await sameSecret('abc', 'abd')).toBe(false);
  });

  it('extrae texto de ambos formatos SSE', () => {
    expect(deltaOf('{"response":"Ho"}')).toBe('Ho');
    expect(deltaOf('{"choices":[{"delta":{"content":"la"}}]}')).toBe('la');
    expect(deltaOf('[DONE]')).toBe('');
  });

  it('convierte SSE partido en trozos a texto', async () => {
    const out = sseToText(
      stream(['data: {"respon', 'se":"Hola "}\n\ndata: {"response":"mundo"}\n', 'data: [DONE]\n']),
    );
    expect(await new Response(out).text()).toBe('Hola mundo');
  });

  it('rechaza sin secreto y llama al modelo con el gateway', async () => {
    let call: unknown[] = [];
    const env = {
      ASSISTANT_SECRET: 's3cr3t',
      MODEL: '@cf/google/gemma-4-26b-a4b-it',
      GATEWAY_ID: 'panoptes',
      MAX_TOKENS: '256',
      AI: {
        run: async (...args: unknown[]) => {
          call = args;
          return stream(['data: {"response":"ok"}\n']);
        },
      },
    } as never;
    const req = (auth?: string) =>
      new Request('https://w/chat', {
        method: 'POST',
        headers: auth ? { authorization: auth } : {},
        body: JSON.stringify({ messages: [{ role: 'user', content: 'hola' }] }),
      });
    expect((await worker.fetch(req(), env)).status).toBe(401);
    expect((await worker.fetch(req('Bearer malo'), env)).status).toBe(401);
    const res = await worker.fetch(req('Bearer s3cr3t'), env);
    expect(await res.text()).toBe('ok');
    expect(call[0]).toBe('@cf/google/gemma-4-26b-a4b-it');
    expect(call[2]).toMatchObject({ gateway: { id: 'panoptes' } });
    expect(call[1]).toMatchObject({
      stream: true,
      max_completion_tokens: 256,
      chat_template_kwargs: { enable_thinking: false },
    });
  });
});
