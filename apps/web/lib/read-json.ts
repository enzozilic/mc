import { DomainError } from '@atalaya/core';
/**
 * Lee JSON con tope de tamaño mientras se recibe (no confía en Content-Length, que
 * un envío chunked puede omitir). Para rutas públicas o con token.
 */
export async function readJsonLimited(req: Request, maxBytes: number): Promise<unknown> {
  const reader = req.body?.getReader();
  if (!reader) throw new DomainError('validation', 'invalid_json');
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new DomainError('validation', 'payload_too_large');
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new DomainError('validation', 'invalid_json');
  }
}
