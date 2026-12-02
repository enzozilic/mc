import { getTranslations } from 'next-intl/server';
import {
  can,
  formatDateTime,
  listComments,
  type CommentEntity,
  type RequestContext,
} from '@atalaya/core';
import { Card } from '@atalaya/ui';
import { CommentsPanel } from './comments';

export async function CommentsSection({
  ctx,
  entityType,
  entityId,
  disabledReason,
}: {
  ctx: RequestContext;
  entityType: CommentEntity;
  entityId: string;
  disabledReason: string | null;
}) {
  const [t, comments] = await Promise.all([
    getTranslations('sgsi.ui'),
    listComments(ctx, entityType, entityId),
  ]);
  const moderator = can(ctx.membership.role, 'organization:update');
  return (
    <Card className="space-y-3">
      <h3 className="font-semibold">{t('comments')}</h3>
      <CommentsPanel
        entityType={entityType}
        entityId={entityId}
        disabledReason={disabledReason}
        comments={comments.map((c) => ({
          id: c.id,
          body: c.body,
          author: c.author,
          at: formatDateTime(c.createdAt, ctx.organization.timezone),
          canDelete: !disabledReason && (c.mine || moderator),
        }))}
      />
    </Card>
  );
}
