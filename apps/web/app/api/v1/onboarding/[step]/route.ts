import { completeOnboardingStep } from '@atalaya/core';
import { withContext } from '@/lib/api';

export const POST = withContext<{ step: string }>('sgsi:write', async (_req, ctx, { step }) => {
  await completeOnboardingStep(ctx, step);
  return { ok: true };
});
