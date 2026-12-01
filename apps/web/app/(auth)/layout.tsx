import { BrandMark } from '@/components/brand';

const appName = process.env.APP_NAME ?? 'Atalaya';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-bg p-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center justify-center gap-2">
          <BrandMark className="size-9" />
          <span className="text-xl font-semibold tracking-tight">{appName}</span>
        </div>
        {children}
      </div>
    </main>
  );
}
