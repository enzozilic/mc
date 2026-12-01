import { readStoredFile } from '@/lib/storage';
import { loadPublicTrustLogo } from '@/lib/public-trust';

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const file = await loadPublicTrustLogo(slug, new URL(req.url).searchParams.get('t'));
  if (!file || !file.mimeType.startsWith('image/'))
    return new Response('Not found', { status: 404 });
  return new Response(await readStoredFile(file.storageKey), {
    headers: {
      'Content-Type': file.mimeType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
