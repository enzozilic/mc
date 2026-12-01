import { getTranslations } from 'next-intl/server';
import { getPageContext } from '@/lib/context';
import { navForRole } from '@/lib/nav';
import { SettingsTabs } from './settings-tabs';

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getPageContext();
  const t = await getTranslations('nav.items');
  const items = navForRole(ctx.membership.role).settings.map((i) => ({
    href: i.href,
    label: t(i.key),
  }));
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <SettingsTabs items={items} />
      {children}
    </div>
  );
}
