import { getTranslations } from 'next-intl/server';
import { BellRing, FileCheck2, ShieldCheck } from 'lucide-react';
import { BrandMark } from '@/components/brand';

const appName = process.env.APP_NAME ?? 'Panoptes';

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations('auth.brand');
  const points = [
    { icon: ShieldCheck, text: t('p1') },
    { icon: FileCheck2, text: t('p2') },
    { icon: BellRing, text: t('p3') },
  ];
  return (
    <div className="grid min-h-screen bg-bg lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <aside className="relative hidden overflow-hidden bg-sidebar p-12 text-sidebar-fg lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 -right-40 size-[28rem] rounded-full bg-accent/10 blur-3xl"
        />
        <div className="flex items-center gap-2">
          <BrandMark className="size-9" />
          <span className="text-xl font-semibold tracking-tight">{appName}</span>
        </div>
        <div className="relative max-w-md space-y-8">
          <h2 className="text-3xl leading-tight font-semibold tracking-tight">{t('headline')}</h2>
          <ul className="space-y-4">
            {points.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3 text-sidebar-muted">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar-active text-accent">
                  <Icon aria-hidden className="size-4" />
                </span>
                <span className="pt-1 text-[15px]">{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-sidebar-muted">{t('footer')}</p>
      </aside>
      <main className="flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-sm animate-page-in">
          <div className="mb-8 flex items-center justify-center gap-2 lg:hidden">
            <BrandMark className="size-9" />
            <span className="text-xl font-semibold tracking-tight">{appName}</span>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
