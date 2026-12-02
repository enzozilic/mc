import { addComment, COMMENT_ENTITIES, listComments, type CommentEntity } from '@atalaya/core';
import { jsonError, readJson, withContext } from '@/lib/api';

export const GET = withContext('sgsi:read', async (req, ctx) => {
  const u = new URL(req.url);
  const type = u.searchParams.get('entityType') as CommentEntity;
  const id = u.searchParams.get('entityId') ?? '';
  if (!COMMENT_ENTITIES.includes(type) || !id) return jsonError(400, 'validation');
  return { comments: await listComments(ctx, type, id) };
});

export const POST = withContext(
  'comments:create',
  async (req, ctx) => ({ comment: { id: (await addComment(ctx, await readJson(req))).id } }),
  { limit: 30 },
);
