import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { getInvitationPreview } from '@atalaya/core';
import { getSystemPrisma } from '@atalaya/db/unsafe';
import { Button, buttonVariants, Card } from '@atalaya/ui';
import { BrandMark } from '@/components/brand';
import { getSessionUser } from '@/lib/context';
import { acceptInvitationAction } from './actions';

export const metadata = { title: 'Invitación' };

export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error } = await searchParams;
  const t = await getTranslations('invite');
  const tr = await getTranslations('roles');
  const preview = await getInvitationPreview(getSystemPrisma(), token);
  const user = await getSessionUser();

  let body: React.ReactNode;
  if (preview.state !== 'valid') {
    body = <p className="text-sm">{t(preview.state)}</p>;
  } else if (!user) {
    body = (
      <>
        <p className="text-sm">
          {t('valid', { org: preview.organizationName, role: tr(preview.role) })}
        </p>
        <Link
          className={buttonVariants({ className: 'w-full' })}
          href={`/login?callbackUrl=${encodeURIComponent(`/invite/${token}`)}`}
        >
          {t('signInAs', { email: preview.email })}
        </Link>
      </>
    );
  } else if (
    user.email.toLowerCase() !== preview.email.toLowerCase() ||
    error === 'invitation_email_mismatch'
  ) {
    body = (
      <p role="alert" className="text-sm text-danger">
        {t('mismatch', { email: preview.email })}
      </p>
    );
  } else {
    body = (
      <form action={acceptInvitationAction} className="space-y-4">
        <input type="hidden" name="token" value={token} />
        <p className="text-sm">
          {t('valid', { org: preview.organizationName, role: tr(preview.role) })}
        </p>
        <Button type="submit" className="w-full">
          {t('accept')}
        </Button>
      </form>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md space-y-4 p-6">
        <BrandMark className="size-9" />
        <h1 className="text-xl font-semibold">{t('title')}</h1>
        {body}
      </Card>
    </main>
  );
}
