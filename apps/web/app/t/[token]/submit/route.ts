import { NextResponse } from 'next/server';
import { z } from 'zod';
import { submitQuiz } from '@/lib/public-training';
import { readJsonLimited } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { routeBucket } from '@/lib/route-bucket';

const body = z.object({ answers: z.record(z.string().max(40), z.number().int().min(0).max(10)) });

/** Envío del cuestionario (sin sesión). Límite por token para evitar fuerza bruta. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const rl = await rateLimit(`training:${routeBucket(req)}:${token.slice(0, 12)}`, 10, 300);
  if (!rl.allowed) return NextResponse.json({ error: { code: 'rate_limited' } }, { status: 429 });
  const parsed = body.safeParse(await readJsonLimited(req, 32 * 1024).catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: { code: 'validation' } }, { status: 422 });
  const r = await submitQuiz(token, parsed.data.answers);
  if (!r) return NextResponse.json({ error: { code: 'not_found' } }, { status: 404 });
  return NextResponse.json({
    passed: r.passed,
    score: r.score,
    correct: r.correct,
    total: r.total,
  });
}
