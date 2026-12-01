import { switchOrganizationSchema } from '@atalaya/core';
import { readJson, withContext } from '@/lib/api';
import { switchOrganization } from '@/lib/org-switch';

export const POST = withContext('organization:read', async (req, ctx) => {
  const { organizationId } = switchOrganizationSchema.parse(await readJson(req));
  const m = await switchOrganization(ctx.user.id, organizationId);
  return { organizationId: m.organizationId, role: m.role };
});
