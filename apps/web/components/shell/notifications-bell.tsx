'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Bell } from 'lucide-react';

interface Item {
  id: string;
  title: string;
  body?: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}

/** Campana de notificaciones: contador del servidor y lista al abrir. */
export function NotificationsBell({ initialUnread }: { initialUnread: number }) {
  const t = useTranslations('notifications');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(initialUnread);
  const [items, setItems] = useState<Item[] | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function load() {
    const res = await fetch('/api/v1/notifications');
    if (!res.ok) return;
    const data = (await res.json()) as { unread: number; items: Item[] };
    setItems(data.items);
    setUnread(data.unread);
  }

  async function markAll() {
    await fetch('/api/v1/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ all: true }),
    });
    setUnread(0);
    setItems((s) => s?.map((i) => ({ ...i, read: true })) ?? null);
    router.refresh();
  }

  async function openItem(i: Item) {
    if (!i.read) {
      await fetch('/api/v1/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [i.id] }),
      });
      setUnread((n) => Math.max(0, n - 1));
    }
    setOpen(false);
    if (i.link) router.push(i.link);
  }

  const label = unread > 0 ? t('bellUnread', { count: unread }) : t('bell');
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen((o) => !o);
          if (!open) void load();
        }}
        className="relative rounded-md p-2 text-muted hover:bg-surface-2 hover:text-fg"
      >
        <Bell aria-hidden className="size-5" />
        {unread > 0 ? (
          <span
            aria-hidden
            className="absolute right-1 top-1 min-w-4 rounded-full bg-danger px-1 text-center text-[10px] font-semibold leading-4 text-white"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label={t('title')}
          className="absolute right-0 z-40 mt-2 w-80 rounded-lg border border-border bg-surface shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-sm font-semibold">{t('title')}</span>
            {unread > 0 ? (
              <button
                type="button"
                onClick={markAll}
                className="text-xs text-primary hover:underline"
              >
                {t('markAll')}
              </button>
            ) : null}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {items === null ? <li className="p-3 text-sm text-muted">…</li> : null}
            {items?.length === 0 ? <li className="p-3 text-sm text-muted">{t('empty')}</li> : null}
            {items?.map((i) => (
              <li key={i.id}>
                <button
                  type="button"
                  onClick={() => openItem(i)}
                  className={`block w-full border-b border-border px-3 py-2 text-left text-sm hover:bg-surface-2 ${i.read ? 'text-muted' : 'font-medium'}`}
                >
                  {!i.read ? <span className="sr-only">{t('unread')}: </span> : null}
                  {i.title}
                  {i.body ? (
                    <span className="block text-xs font-normal text-muted">{i.body}</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="block px-3 py-2 text-center text-xs text-primary hover:underline"
          >
            {t('seeAll')}
          </Link>
        </div>
      ) : null}
    </div>
  );
}
