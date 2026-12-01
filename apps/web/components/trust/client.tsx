'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ExplainedButton, FieldError, Input, Label, Select } from '@atalaya/ui';
import { useApi } from '@/components/sgsi/client';

/** Crea un enlace compartido y muestra la URL (con el token) una sola vez. */
export function ShareLinkForm({ disabledReason }: { disabledReason: string | null }) {
  const t = useTranslations('trust');
  const tc = useTranslations('common');
  const router = useRouter();
  const [name, setName] = useState('');
  const [expiresIn, setExpiresIn] = useState<'24h' | '7d' | 'never'>('7d');
  const [recipients, setRecipients] = useState('');
  const [url, setUrl] = useState<string | null>(null);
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
          const res = await fetch('/api/v1/trust/links', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name,
              expiresIn,
              recipients: recipients
                .split(/[,\s]+/)
                .map((r) => r.trim())
                .filter(Boolean),
            }),
          });
          setPending(false);
          if (!res.ok) return setError(tc('error'));
          setUrl(((await res.json()) as { url: string }).url);
          setName('');
          setRecipients('');
          router.refresh();
        }}
      >
        <div className="space-y-1">
          <Label htmlFor="link-name">{t('linkName')}</Label>
          <Input
            id="link-name"
            value={name}
            minLength={2}
            required
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="link-exp">{t('expiresIn')}</Label>
          <Select
            id="link-exp"
            value={expiresIn}
            onChange={(e) => setExpiresIn(e.target.value as typeof expiresIn)}
          >
            {(['24h', '7d', 'never'] as const).map((v) => (
              <option key={v} value={v}>
                {t(`expiry.${v}`)}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-56 flex-1 space-y-1">
          <Label htmlFor="link-rcpt">{t('recipients')}</Label>
          <Input
            id="link-rcpt"
            value={recipients}
            onChange={(e) => setRecipients(e.target.value)}
          />
        </div>
        <ExplainedButton type="submit" disabled={pending} disabledReason={disabledReason}>
          {t('createLink')}
        </ExplainedButton>
      </form>
      <FieldError>{error}</FieldError>
      {url ? (
        <div
          role="status"
          className="space-y-1 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm"
        >
          <p className="font-medium">{t('linkOnce')}</p>
          <code
            className="block break-all rounded bg-surface-2 p-2 text-xs"
            data-testid="share-url"
          >
            {url}
          </code>
        </div>
      ) : null}
    </div>
  );
}

/** Selector de visibilidad de un documento en el reporte (aplica al cambiar). */
export function VisibilitySelect({
  documentId,
  value,
  label,
  disabledReason,
}: {
  documentId: string;
  value: string;
  label: string;
  disabledReason: string | null;
}) {
  const t = useTranslations('trust');
  const { call, pending, error } = useApi();
  return (
    <span className="inline-flex flex-col gap-1">
      <Select
        aria-label={label}
        className="h-8 w-44"
        value={value}
        disabled={pending || !!disabledReason}
        title={disabledReason ?? undefined}
        onChange={(e) =>
          call('PATCH', '/api/v1/trust/documents', { documentId, visibility: e.target.value })
        }
      >
        {(['private', 'public', 'on_request', 'nda'] as const).map((v) => (
          <option key={v} value={v}>
            {t(`visibility.${v}`)}
          </option>
        ))}
      </Select>
      <FieldError>{error}</FieldError>
    </span>
  );
}

/** Descarga un archivo generado por POST (p. ej. el paquete de auditoría). */
export function PostDownloadButton({
  url,
  label,
  pendingLabel,
  disabledReason,
}: {
  url: string;
  label: string;
  pendingLabel: string;
  disabledReason: string | null;
}) {
  const tc = useTranslations('common');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col gap-1">
      <ExplainedButton
        disabled={pending}
        disabledReason={disabledReason}
        onClick={async () => {
          setPending(true);
          setError(null);
          const res = await fetch(url, { method: 'POST' });
          setPending(false);
          if (!res.ok) return setError(tc('error'));
          const name =
            /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ??
            'descarga';
          const href = URL.createObjectURL(await res.blob());
          const a = document.createElement('a');
          a.href = href;
          a.download = name;
          a.click();
          URL.revokeObjectURL(href);
        }}
      >
        {pending ? pendingLabel : label}
      </ExplainedButton>
      <FieldError>{error}</FieldError>
    </span>
  );
}
