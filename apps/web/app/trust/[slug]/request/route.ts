import { NextResponse } from 'next/server';
import { readJsonLimited, toErrorResponse } from '@/lib/api';
import { clientIp } from '@/lib/client-ip';
import { submitTrustAccessRequest } from '@/lib/public-trust';
import { rateLimit } from '@/lib/rate-limit';

/** Solicitud de acceso al reporte (sin sesión): límite por IP y por reporte. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ip = clientIp(req.headers);
  const [perIp, perReport] = await Promise.all([
    rateLimit(`trust-request:ip:${ip}`, 5, 3600),
    rateLimit(`trust-request:slug:${slug.slice(0, 80)}`, 60, 3600),
  ]);
  if (!perIp.allowed || !perReport.allowed)
    return NextResponse.json({ error: { code: 'rate_limited' } }, { status: 429 });
  try {
    const body = await readJsonLimited(req, 16 * 1024);
    return NextResponse.json(await submitTrustAccessRequest(slug, body, ip));
  } catch (e) {
    return toErrorResponse(e);
  }
}
