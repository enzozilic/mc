import { addTrustFaq } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';

export const POST = withContext('trustReport:edit', async (req, ctx) => ({
  faq: await addTrustFaq(ctx, await readJson(req)),
}));
