'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ExplainedButton, FieldError, Input, Label } from '@atalaya/ui';

/** Crea un token de ingesta y lo muestra una única vez (no se puede recuperar después). */
export function CreateTokenForm({
  disabledReason,
  kind = 'devices',
}: {
  disabledReason: string | null;
  kind?: 'devices' | 'incidents';
}) {
  const t = useTranslations('monitoring');
  const tc = useTranslations('common');
  const router = useRouter();
  const [name, setName] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <div className="space-y-2">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setPending(true);
          setError(null);
          const res = await fetch('/api/v1/monitoring/tokens', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, kind }),
          });
          setPending(false);
          if (!res.ok) return setError(tc('error'));
          setToken(((await res.json()) as { token: string }).token);
          setName('');
          router.refresh();
        }}
      >
        <div className="space-y-1">
          <Label htmlFor="token-name">{t('tokenName')}</Label>
          <Input
            id="token-name"
            value={name}
            minLength={2}
            required
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <ExplainedButton type="submit" disabled={pending} disabledReason={disabledReason}>
          {t('createToken')}
        </ExplainedButton>
      </form>
      <FieldError>{error}</FieldError>
      {token ? (
        <div
          role="status"
          className="space-y-1 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm"
        >
          <p className="font-medium">{t('tokenOnce')}</p>
          <code
            className="block break-all rounded bg-surface-2 p-2 text-xs"
            data-testid="ingest-token"
          >
            {token}
          </code>
        </div>
      ) : null}
    </div>
  );
}
