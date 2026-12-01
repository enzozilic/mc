import { NextResponse } from 'next/server';
import { ingestIncidents } from '@atalaya/core';
import { forTenant } from '@atalaya/db';
import { readJson, toErrorResponse } from '@/lib/api';
import { withIngestToken } from '@/lib/ingest';

/**
 * Ingesta de incidentes desde un SIEM/EDR.
 * POST { incidents: [{ title, severity, description?, category?, detectedAt? }] }
 */
export function POST(req: Request) {
  return withIngestToken(req, 'incidents', async (organizationId) => {
    try {
      return NextResponse.json(
        await ingestIncidents(forTenant({ organizationId }), organizationId, await readJson(req)),
      );
    } catch (err) {
      return toErrorResponse(err);
    }
  });
}
