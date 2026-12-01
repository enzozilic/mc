import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { AppWindow } from 'lucide-react';
import { can, listCheckResults } from '@atalaya/core';
import { EmptyState } from '@atalaya/ui';
import { ModulePage } from '@/components/module-page';
import { ResultsTable } from '@/components/monitoring/results';
import { getPageContext } from '@/lib/context';

export const metadata = { title: 'Seguridad de apps' };

export default async function AppsPage() {
  const ctx = await getPageContext();
  if (!can(ctx.membership.role, 'monitoring:read')) return <ModulePage moduleKey="appSecurity" />;
  const [rows, t] = await Promise.all([
    listCheckResults(ctx, ['github', 'google_workspace', 'microsoft_365', 'slack', 'jira']),
    getTranslations('monitoring'),
  ]);
  return (
    <ModulePage moduleKey="appSecurity">
      {rows.length === 0 ? (
        <EmptyState
          icon={<AppWindow />}
          title={t('noResults')}
          action={
            <Link href="/settings/integrations" className="text-sm text-primary hover:underline">
              {t('goIntegrations')}
            </Link>
          }
        />
      ) : (
        <ResultsTable rows={rows} timeZone={ctx.organization.timezone} showTarget />
      )}
    </ModulePage>
  );
}
