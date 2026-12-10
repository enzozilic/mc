'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowUp, RotateCcw, Square } from 'lucide-react';
import { Button, Spinner } from '@atalaya/ui';
import { Markdown } from './markdown';

type Msg = { role: 'user' | 'assistant'; content: string };

/** Conversación con el asistente; la respuesta llega en streaming (texto plano). */
export function AssistantChat() {
  const t = useTranslations('floating');
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    const history: Msg[] = [...messages, { role: 'user', content: q }];
    setMessages([...history, { role: 'assistant', content: '' }]);
    setInput('');
    setError(null);
    setBusy(true);
    const ctl = new AbortController();
    abort.current = ctl;
    try {
      const res = await fetch('/api/v1/assistant', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: history.slice(-20) }),
        signal: ctl.signal,
      });
      if (!res.ok || !res.body) {
        const code = ((await res.json().catch(() => null)) as { error?: { code?: string } } | null)
          ?.error?.code;
        throw new Error(
          code === 'assistant_not_configured'
            ? t('notConfigured')
            : code === 'rate_limited'
              ? t('rateLimited')
              : t('error'),
        );
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = dec.decode(value, { stream: true });
        setMessages((m) => {
          const copy = m.slice();
          const last = copy[copy.length - 1]!;
          copy[copy.length - 1] = { ...last, content: last.content + chunk };
          return copy;
        });
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        setError((e as Error).message);
        // Quita la respuesta vacía para poder reintentar.
        setMessages((m) => (m[m.length - 1]?.content ? m : m.slice(0, -1)));
      }
    } finally {
      setBusy(false);
      abort.current = null;
    }
  };

  const suggestions = [t('s1'), t('s2'), t('s3')];

  return (
    <div className="flex h-[min(32rem,70vh)] flex-col">
      <div className="-mx-4 flex-1 space-y-3 overflow-y-auto px-4" aria-live="polite">
        {messages.length === 0 ? (
          <div className="space-y-3 pt-1">
            <p className="text-sm text-muted">{t('intro')}</p>
            <ul className="space-y-1.5">
              {suggestions.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => send(s)}
                    className="w-full rounded-md border border-border px-3 py-2 text-left text-sm transition-colors hover:border-primary hover:bg-primary-soft"
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          messages.map((m, i) => (
            <div
              key={i}
              className={
                m.role === 'user'
                  ? 'ml-8 rounded-lg rounded-br-sm bg-primary px-3 py-2 text-sm text-primary-fg'
                  : 'mr-4 rounded-lg rounded-bl-sm bg-surface-2 px-3 py-2 text-sm'
              }
            >
              <span className="sr-only">{m.role === 'user' ? t('you') : t('assistant')}: </span>
              {m.content ? (
                m.role === 'assistant' ? (
                  <Markdown text={m.content} />
                ) : (
                  <span className="whitespace-pre-wrap">{m.content}</span>
                )
              ) : busy && i === messages.length - 1 ? (
                <Spinner />
              ) : null}
            </div>
          ))
        )}
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <div ref={end} />
      </div>
      <form
        className="mt-3 flex items-end gap-2 border-t border-border pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <label className="sr-only" htmlFor="assistant-input">
          {t('placeholder')}
        </label>
        <textarea
          id="assistant-input"
          rows={1}
          value={input}
          maxLength={4000}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send(input);
            }
          }}
          placeholder={t('placeholder')}
          className="max-h-32 min-h-9 flex-1 resize-none rounded-md border border-border-strong bg-surface px-3 py-2 text-sm outline-none placeholder:text-subtle focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/40"
        />
        {busy ? (
          <Button
            type="button"
            size="icon"
            variant="secondary"
            aria-label={t('stop')}
            onClick={() => abort.current?.abort()}
          >
            <Square aria-hidden />
          </Button>
        ) : (
          <Button type="submit" size="icon" aria-label={t('send')} disabled={!input.trim()}>
            <ArrowUp aria-hidden />
          </Button>
        )}
      </form>
      {messages.length > 0 && !busy ? (
        <button
          type="button"
          onClick={() => {
            setMessages([]);
            setError(null);
          }}
          className="mt-2 inline-flex items-center gap-1 self-start text-xs text-muted hover:text-fg"
        >
          <RotateCcw aria-hidden className="size-3" />
          {t('newChat')}
        </button>
      ) : null}
      <p className="mt-1 text-[11px] text-subtle">{t('disclaimer')}</p>
    </div>
  );
}
