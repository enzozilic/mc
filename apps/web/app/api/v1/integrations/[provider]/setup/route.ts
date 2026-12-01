import { DomainError, prepareAws } from '@atalaya/core';
import { withContext } from '@/lib/api';

/** AWS: ExternalId de la organización y política de confianza para crear el rol. */
export const GET = withContext<{ provider: string }>(
  'integrations:manage',
  async (_req, ctx, { provider }) => {
    if (provider !== 'aws') throw new DomainError('not_found');
    return prepareAws(ctx);
  },
);
