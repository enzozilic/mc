'use client';
import * as React from 'react';
import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react';
import { cn } from '../cn';

export type ToastTone = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
}

/**
 * Notificaciones efímeras. `toast()` puede llamarse desde cualquier componente
 * cliente; el <Toaster /> montado en el layout las muestra en una región aria-live.
 */
const listeners = new Set<(t: ToastItem) => void>();
let seq = 0;

export function toast(title: string, opts: { tone?: ToastTone; description?: string } = {}) {
  const item: ToastItem = {
    id: ++seq,
    tone: opts.tone ?? 'success',
    title,
    description: opts.description,
  };
  listeners.forEach((l) => l(item));
}

const icons = { success: CheckCircle2, error: CircleAlert, info: Info };
const toneClass: Record<ToastTone, string> = {
  success: 'text-success',
  error: 'text-danger',
  info: 'text-info',
};

export function Toaster({ closeLabel = 'Cerrar' }: { closeLabel?: string }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const dismiss = React.useCallback(
    (id: number) => setItems((s) => s.filter((t) => t.id !== id)),
    [],
  );

  React.useEffect(() => {
    const add = (t: ToastItem) => {
      setItems((s) => [...s.slice(-3), t]);
      window.setTimeout(() => dismiss(t.id), t.tone === 'error' ? 7000 : 4000);
    };
    listeners.add(add);
    return () => {
      listeners.delete(add);
    };
  }, [dismiss]);

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:items-end"
    >
      {items.map((t) => {
        const Icon = icons[t.tone];
        return (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className="pointer-events-auto flex w-full max-w-sm animate-toast-in items-start gap-3 rounded-lg border border-border bg-surface p-3 pr-2 shadow-lg"
          >
            <Icon aria-hidden className={cn('mt-0.5 size-5 shrink-0', toneClass[t.tone])} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{t.title}</p>
              {t.description ? <p className="mt-0.5 text-sm text-muted">{t.description}</p> : null}
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label={closeLabel}
              className="grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg"
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
