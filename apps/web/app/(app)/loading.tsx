import { Skeleton } from '@atalaya/ui';

export default function Loading() {
  return (
    <div className="mx-auto max-w-7xl space-y-4" aria-busy="true" aria-live="polite">
      <span className="sr-only">Cargando…</span>
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-4 w-96" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
