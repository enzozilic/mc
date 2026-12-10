'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Button, ExplainedButton, FieldError, Input, Label, toast } from '@atalaya/ui';

type Body = FormData | Record<string, unknown> | undefined;

/** Llama a la API y refresca la página; traduce el código de error a un mensaje. */
export function useApi() {
  const router = useRouter();
  const t = useTranslations('sgsi.errors');
  const tc = useTranslations('common');
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function call(method: string, url: string, body?: Body, onOk?: () => void) {
    setError(null);
    start(async () => {
      const isForm = body instanceof FormData;
      const res = await fetch(url, {
        method,
        headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
        body: isForm ? body : body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          error?: {
            code?: string;
            details?: { reason?: string; cause?: string } | { message?: string }[];
          };
        };
        const details = data.error?.details;
        const code =
          (details && !Array.isArray(details) && details.reason) || data.error?.code || 'error';
        const zodMsg = Array.isArray(details) ? details[0]?.message : undefined;
        // Causa técnica de un conector (p. ej. gravityzone_unauthorized): se traduce si se conoce.
        const cause =
          details && !Array.isArray(details) && 'cause' in details ? String(details.cause) : null;
        const causeKey = cause ? `cause.${cause.replace(/[^a-z0-9_]/gi, '_').slice(0, 60)}` : null;
        const causeText = cause ? (causeKey && t.has(causeKey) ? t(causeKey) : cause) : null;
        const base = t.has(code) ? t(code) : (zodMsg ?? tc('error'));
        const message = causeText ? `${base} ${causeText}` : base;
        setError(message);
        // El detalle ya se muestra junto al formulario; el toast solo avisa.
        toast(tc('toastError'), { tone: 'error' });
        return;
      }
      if (method !== 'GET') toast(tc('toastSaved'));
      onOk?.();
      router.refresh();
    });
  }
  return { call, pending, error };
}

export interface ActionItem {
  action: string;
  label: string;
  allowed: boolean;
  disabledReason: string | null;
  requiresNote: boolean;
}

export function TransitionButtons({
  activityId,
  actions,
}: {
  activityId: string;
  actions: ActionItem[];
}) {
  const t = useTranslations('sgsi.ui');
  const { call, pending, error } = useApi();
  const [note, setNote] = useState('');
  const needsNote = actions.some((a) => a.requiresNote && a.allowed);
  return (
    <div className="space-y-3">
      {needsNote ? (
        <div className="space-y-1">
          <Label htmlFor="transition-note">{t('note')}</Label>
          <textarea
            id="transition-note"
            className="min-h-20 w-full rounded-md border border-border bg-surface p-2 text-sm"
            value={note}
            maxLength={2000}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <ExplainedButton
            key={a.action}
            variant={a.requiresNote ? 'outline' : 'primary'}
            disabled={pending}
            disabledReason={a.disabledReason}
            onClick={() =>
              call(
                'POST',
                `/api/v1/activities/${activityId}/transitions`,
                {
                  action: a.action,
                  note: note || null,
                },
                () => setNote(''),
              )
            }
          >
            {a.label}
          </ExplainedButton>
        ))}
      </div>
      <FieldError>{error}</FieldError>
    </div>
  );
}

export function LinkForm({
  activityId,
  disabledReason,
}: {
  activityId: string;
  disabledReason: string | null;
}) {
  const t = useTranslations('sgsi.ui');
  const { call, pending, error } = useApi();
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        call('POST', `/api/v1/activities/${activityId}/links`, { title, url }, () => {
          setTitle('');
          setUrl('');
        });
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="link-title">{t('title')}</Label>
        <Input id="link-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
      </div>
      <div className="min-w-64 flex-1 space-y-1">
        <Label htmlFor="link-url">{t('url')}</Label>
        <Input
          id="link-url"
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          required
        />
      </div>
      <ExplainedButton
        type="submit"
        variant="outline"
        disabled={pending}
        disabledReason={disabledReason}
      >
        {t('addLink')}
      </ExplainedButton>
      <FieldError>{error}</FieldError>
    </form>
  );
}

export function UploadForm({
  url,
  label,
  disabledReason,
}: {
  url: string;
  label: string;
  disabledReason: string | null;
}) {
  const t = useTranslations('sgsi.ui');
  const { call, pending, error } = useApi();
  const [file, setFile] = useState<File | null>(null);
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!file) return;
        const fd = new FormData();
        fd.set('file', file);
        call('POST', url, fd, () => setFile(null));
      }}
    >
      <input
        type="file"
        aria-label={t('file')}
        accept=".pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg"
        className="text-sm"
        disabled={!!disabledReason}
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
      />
      <ExplainedButton type="submit" disabled={pending || !file} disabledReason={disabledReason}>
        {label}
      </ExplainedButton>
      <FieldError>{error}</FieldError>
    </form>
  );
}

export function PostButton({
  url,
  label,
  body,
  disabledReason,
  variant = 'outline',
}: {
  url: string;
  label: string;
  body?: Record<string, unknown>;
  disabledReason: string | null;
  variant?: 'primary' | 'outline';
}) {
  const { call, pending, error } = useApi();
  return (
    <span className="inline-flex flex-col gap-1">
      <ExplainedButton
        variant={variant}
        size="sm"
        disabled={pending}
        disabledReason={disabledReason}
        onClick={() => call('POST', url, body ?? {})}
      >
        {label}
      </ExplainedButton>
      <FieldError>{error}</FieldError>
    </span>
  );
}

export function ApplicabilityToggle({
  requirementId,
  applicable,
  disabledReason,
}: {
  requirementId: string;
  applicable: boolean;
  disabledReason: string | null;
}) {
  const t = useTranslations('sgsi.ui');
  const { call, pending, error } = useApi();
  const [open, setOpen] = useState(false);
  const [justification, setJustification] = useState('');
  const url = `/api/v1/controls/${requirementId}/applicability`;
  if (applicable && open) {
    return (
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          call('PUT', url, { applicable: false, justification }, () => setOpen(false));
        }}
      >
        <Input
          aria-label={t('justification')}
          placeholder={t('justification')}
          value={justification}
          minLength={10}
          required
          onChange={(e) => setJustification(e.target.value)}
        />
        <Button size="sm" type="submit" disabled={pending}>
          {t('exclude')}
        </Button>
        <FieldError>{error}</FieldError>
      </form>
    );
  }
  return (
    <span className="inline-flex flex-col gap-1">
      <ExplainedButton
        size="sm"
        variant="outline"
        disabled={pending}
        disabledReason={disabledReason}
        onClick={() => (applicable ? setOpen(true) : call('PUT', url, { applicable: true }))}
      >
        {applicable ? t('exclude') : t('include')}
      </ExplainedButton>
      <FieldError>{error}</FieldError>
    </span>
  );
}
