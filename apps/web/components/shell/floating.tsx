'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MessageCircle, Sparkles, X } from 'lucide-react';
import { AssistantChat } from '@/components/assistant/chat';

/** Asistente IA (Workers AI vía el Worker propio) y chat de soporte opcional. */
export function FloatingActions({
  support,
  supportId,
  nonce,
}: {
  support: string;
  supportId: string;
  nonce?: string;
}) {
  const t = useTranslations('floating');
  const [open, setOpen] = useState(false);
  const supportEnabled = Boolean(support && supportId);

  useEffect(() => {
    if (!supportEnabled || support !== 'crisp') return;
    const w = window as unknown as { $crisp?: unknown[]; CRISP_WEBSITE_ID?: string };
    w.$crisp = [['do', 'chat:hide']];
    w.CRISP_WEBSITE_ID = supportId;
    const s = document.createElement('script');
    s.src = 'https://client.crisp.chat/l.js';
    s.async = true;
    if (nonce) s.nonce = nonce;
    document.head.appendChild(s);
  }, [support, supportId, supportEnabled, nonce]);

  const openSupport = () => {
    const w = window as unknown as { $crisp?: unknown[][]; Intercom?: (cmd: string) => void };
    if (support === 'crisp') w.$crisp?.push(['do', 'chat:open']);
    if (support === 'intercom') w.Intercom?.('show');
  };

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
      {open && (
        <div
          role="dialog"
          aria-label={t('assistant')}
          className="w-[min(28rem,calc(100vw-2.5rem))] animate-scale-in rounded-xl border border-border bg-surface p-4 shadow-lg"
        >
          <div className="mb-2 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Sparkles aria-hidden className="size-4 text-accent" />
              {t('assistant')}
            </h2>
            <button
              type="button"
              aria-label="Cerrar"
              onClick={() => setOpen(false)}
              className="rounded p-1 hover:bg-surface-2"
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
          <AssistantChat />
        </div>
      )}
      {supportEnabled && (
        <button
          type="button"
          onClick={openSupport}
          aria-label={t('support')}
          className="flex size-12 items-center justify-center rounded-full border border-border bg-surface text-primary shadow-lg hover:bg-surface-2"
        >
          <MessageCircle aria-hidden className="size-5" />
        </button>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={t('assistant')}
        className="flex size-12 items-center justify-center rounded-full bg-primary text-primary-fg shadow-lg hover:bg-primary/90"
      >
        <Sparkles aria-hidden className="size-5" />
      </button>
    </div>
  );
}
