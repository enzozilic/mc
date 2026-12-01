'use client';

import { Button, EmptyState } from '@atalaya/ui';

export default function ErrorBoundary({ reset }: { error: Error; reset: () => void }) {
  return (
    <EmptyState
      title="Algo salió mal"
      description="No pudimos cargar esta sección."
      action={<Button onClick={reset}>Reintentar</Button>}
    />
  );
}
