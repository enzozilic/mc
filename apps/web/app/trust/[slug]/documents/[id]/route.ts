import { readStoredFile } from '@/lib/storage';
import { loadPublicTrustFile } from '@/lib/public-trust';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ slug: string; id: string }> },
) {
  const { slug, id } = await params;
  const token = new URL(req.url).searchParams.get('t');
  const file = await loadPublicTrustFile(slug, id, token);
  if (!file) return new Response('Not found', { status: 404 });
  return new Response(await readStoredFile(file.storageKey), {
    headers: {
      'Content-Type': file.mimeType,
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
