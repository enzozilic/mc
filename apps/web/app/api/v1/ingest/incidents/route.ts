import { NextResponse } from 'next/server';
import { ingestIncidents } from '@atalaya/core';
import { forTenant } from '@atalaya/db';
import { readJsonLimited, toErrorResponse } from '@/lib/api';
import { withIngestToken } from '@/lib/ingest';

/**
 * Ingesta de incidentes desde un SIEM/EDR.
 * POST { incidents: [{ title, severity, description?, category?, detectedAt? }] }
 */
export function POST(req: Request) {
  return withIngestToken(req, 'incidents', async (organizationId) => {
    try {
      return NextResponse.json(
        await ingestIncidents(
          forTenant({ organizationId }),
          organizationId,
          await readJsonLimited(req, 1024 * 1024),
        ),
      );
    } catch (err) {
      return toErrorResponse(err);
    }
  });
}
