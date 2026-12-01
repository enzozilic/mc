import { loadCertificate } from '@/lib/public-training';
import { readStoredFile } from '@/lib/storage';

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const file = await loadCertificate(token);
  if (!file) return new Response('Not found', { status: 404 });
  return new Response(await readStoredFile(file.storageKey), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
