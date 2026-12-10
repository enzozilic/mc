'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { TriangleAlert } from 'lucide-react';
import { Button, buttonVariants, EmptyState } from '@atalaya/ui';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto max-w-2xl pt-10">
      <EmptyState
        icon={<TriangleAlert />}
        title="Algo salió mal"
        description="No pudimos cargar esta sección. Puedes reintentar o volver al inicio; si el problema sigue, escríbenos."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={reset}>Reintentar</Button>
            <Link href="/" className={buttonVariants({ variant: 'secondary' })}>
              Volver al inicio
            </Link>
          </div>
        }
      />
      {error.digest ? (
        <p className="mt-3 text-center font-mono text-xs text-subtle">Ref. {error.digest}</p>
      ) : null}
    </div>
  );
}
