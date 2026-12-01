import { NextResponse } from 'next/server';
import { getSystemPrisma } from '@atalaya/db/unsafe';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await getSystemPrisma().$queryRaw`SELECT 1`;
    return NextResponse.json({ status: 'ok' });
  } catch {
    return NextResponse.json({ status: 'degraded', db: 'down' }, { status: 503 });
  }
}
