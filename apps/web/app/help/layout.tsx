import Link from 'next/link';
import { BrandMark } from '@/components/brand';

const appName = process.env.APP_NAME ?? 'Panoptes';

/** El centro de ayuda es público: se puede enlazar desde correos y el reporte. */
export default function HelpLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="flex h-14 items-center gap-2 border-b border-border bg-surface px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <BrandMark className="size-7" /> {appName}
        </Link>
        <span className="text-muted">/</span>
        <Link href="/help" className="text-sm text-muted hover:text-fg">
          Ayuda
        </Link>
      </header>
      <main id="main" className="mx-auto max-w-3xl p-6">
        {children}
      </main>
    </div>
  );
}
