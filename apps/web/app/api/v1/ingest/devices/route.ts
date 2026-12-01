import { NextResponse } from 'next/server';
import { upsertDevices } from '@atalaya/core';
import { forTenant } from '@atalaya/db';
import { readJsonLimited, toErrorResponse } from '@/lib/api';
import { withIngestToken } from '@/lib/ingest';

/**
 * Ingesta de equipos desde un agente o MDM.
 * POST { devices: [{ hostname, os?, serial?, ownerEmail?, diskEncrypted?, antivirus?, upToDate?, screenLock? }] }
 */
export function POST(req: Request) {
  return withIngestToken(req, 'devices', async (organizationId) => {
    try {
      const body = await readJsonLimited(req, 1024 * 1024);
      const r = await upsertDevices(forTenant({ organizationId }), organizationId, body, 'agent');
      return NextResponse.json(r);
    } catch (err) {
      return toErrorResponse(err);
    }
  });
}
