import { awsTemplateForOrganization, DomainError } from '@atalaya/core';
import { withContext } from '@/lib/api';

/** Plantilla de CloudFormation prellenada con el ExternalId de la organización. */
export const GET = withContext<{ provider: string }>(
  'integrations:manage',
  async (_req, ctx, { provider }) => {
    if (provider !== 'aws') throw new DomainError('not_found');
    return new Response(await awsTemplateForOrganization(ctx), {
      headers: {
        'Content-Type': 'application/x-yaml; charset=utf-8',
        'Content-Disposition': 'attachment; filename="panoptes-security-audit.yaml"',
        'Cache-Control': 'private, no-store',
      },
    });
  },
);
