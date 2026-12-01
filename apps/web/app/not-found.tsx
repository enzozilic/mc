import Link from 'next/link';
import { buttonVariants, EmptyState } from '@atalaya/ui';

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <EmptyState
        title="Página no encontrada"
        description="La dirección no existe o fue movida."
        action={
          <Link href="/" className={buttonVariants({ variant: 'outline' })}>
            Volver al inicio
          </Link>
        }
      />
    </main>
  );
}
