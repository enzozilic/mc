'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Refresca la página cada `ms` mientras `active` (p. ej. sincronización en curso). */
export function AutoRefresh({ active, ms = 4000 }: { active: boolean; ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => router.refresh(), ms);
    return () => clearInterval(id);
  }, [active, ms, router]);
  return null;
}
