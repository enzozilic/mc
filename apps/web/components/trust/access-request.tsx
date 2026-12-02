'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, FieldError, Input, Label } from '@atalaya/ui';

/** Formulario público para pedir acceso a los documentos restringidos (con NDA). */
export function AccessRequestForm({
  slug,
  nda,
}: {
  slug: string;
  nda: { agreement: string; version: string };
}) {
  const t = useTranslations('trust.public');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  if (state === 'sent')
    return (
      <p role="status" className="rounded-md bg-success/10 p-3 text-sm text-success">
        {t('requestSent')}
      </p>
    );
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const f = new FormData(e.currentTarget);
        setState('sending');
        const res = await fetch(`/trust/${encodeURIComponent(slug)}/request`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: f.get('name'),
            email: f.get('email'),
            company: f.get('company'),
            reason: f.get('reason') || null,
            acceptNda: f.get('acceptNda') === 'on',
            ndaVersion: nda.version,
            website: f.get('website') ?? '',
          }),
        }).catch(() => null);
        if (res?.ok) return setState('sent');
        const code = ((await res?.json().catch(() => null)) as { error?: { code?: string } } | null)
          ?.error?.code;
        setError(
          t.has(`requestErrors.${code}`) ? t(`requestErrors.${code}`) : t('requestErrors.error'),
        );
        setState('idle');
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="ar-name">{t('requestName')}</Label>
        <Input
          id="ar-name"
          name="name"
          required
          minLength={2}
          maxLength={120}
          autoComplete="name"
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ar-email">{t('requestEmail')}</Label>
        <Input
          id="ar-email"
          name="email"
          type="email"
          required
          maxLength={200}
          autoComplete="email"
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ar-company">{t('requestCompany')}</Label>
        <Input
          id="ar-company"
          name="company"
          required
          minLength={2}
          maxLength={160}
          autoComplete="organization"
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ar-reason">{t('requestReason')}</Label>
        <Input id="ar-reason" name="reason" maxLength={1000} />
      </div>
      {/* Campo trampa para bots: oculto a personas y lectores de pantalla. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div className="space-y-2 sm:col-span-2">
        <p className="text-sm font-medium">{t('ndaTitle')}</p>
        <div
          tabIndex={0}
          className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-md border border-border bg-surface-2 p-3 text-xs"
        >
          {nda.agreement}
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="acceptNda" required className="mt-1" />
          <span>{t('ndaAccept')}</span>
        </label>
      </div>
      <FieldError>{error}</FieldError>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={state === 'sending'}>
          {t('requestSubmit')}
        </Button>
      </div>
    </form>
  );
}
