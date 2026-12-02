'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, ExplainedButton, FieldError, Label } from '@atalaya/ui';
import { useApi } from './client';

export interface CommentView {
  id: string;
  body: string;
  author: string | null;
  at: string;
  canDelete: boolean;
}

export function CommentsPanel({
  entityType,
  entityId,
  comments,
  disabledReason,
}: {
  entityType: 'OrgActivity' | 'Document';
  entityId: string;
  comments: CommentView[];
  disabledReason: string | null;
}) {
  const t = useTranslations('sgsi.ui');
  const { call, pending, error } = useApi();
  const [body, setBody] = useState('');
  return (
    <div className="space-y-3">
      {comments.length === 0 ? <p className="text-sm text-muted">{t('noComments')}</p> : null}
      <ul className="space-y-3">
        {comments.map((c) => (
          <li key={c.id} className="rounded-md border border-border p-3 text-sm">
            <div className="flex items-center justify-between gap-2 text-xs text-muted">
              <span>
                {c.author ?? '—'} · {c.at}
              </span>
              {c.canDelete ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  onClick={() => call('DELETE', `/api/v1/comments/${c.id}`)}
                >
                  {t('deleteComment')}
                </Button>
              ) : null}
            </div>
            <p className="mt-1 whitespace-pre-wrap break-words">{c.body}</p>
          </li>
        ))}
      </ul>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (body.trim())
            call('POST', '/api/v1/comments', { entityType, entityId, body }, () => setBody(''));
        }}
      >
        <Label htmlFor={`comment-${entityId}`}>{t('newComment')}</Label>
        <textarea
          className="min-h-20 w-full rounded-md border border-border bg-surface p-2 text-sm"
          id={`comment-${entityId}`}
          value={body}
          maxLength={4000}
          rows={3}
          disabled={!!disabledReason}
          onChange={(e) => setBody(e.target.value)}
        />
        <FieldError>{error}</FieldError>
        <ExplainedButton
          type="submit"
          disabled={pending || !body.trim()}
          disabledReason={disabledReason}
        >
          {t('addComment')}
        </ExplainedButton>
      </form>
    </div>
  );
}
