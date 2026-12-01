import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import ReactMarkdown from 'react-markdown';
import { formatDateOnly } from '@atalaya/core';
import { Card } from '@atalaya/ui';
import { Quiz } from '@/components/ops/quiz';
import { loadTraining } from '@/lib/public-training';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function PublicTrainingPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const [tr, t] = await Promise.all([loadTraining(token), getTranslations('ops.public')]);
  if (!tr) {
    return (
      <main className="mx-auto max-w-xl p-10 text-center">
        <p className="text-muted">{t('notFound')}</p>
      </main>
    );
  }
  return (
    <main id="main" className="mx-auto max-w-3xl space-y-6 p-6 md:p-10">
      <header className="space-y-1">
        <p className="text-sm text-muted">{t('hello', { name: tr.personFirstName })}</p>
        <h1 className="text-2xl font-semibold">{tr.title}</h1>
        <p className="text-sm text-muted">
          {t('assignedBy', { org: tr.organizationName })}
          {tr.dueAt ? ` ${t('due', { date: formatDateOnly(tr.dueAt) })}` : ''}
        </p>
      </header>
      {tr.status === 'passed' ? (
        <Card role="status" className="space-y-2">
          <p className="font-medium">{t('already')}</p>
          {tr.hasCertificate ? (
            <a href={`/t/${token}/certificate`} className="text-primary hover:underline">
              {t('certificate')}
            </a>
          ) : null}
        </Card>
      ) : (
        <>
          {tr.videoUrl ? (
            <a
              href={tr.videoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline"
            >
              {t('video')}
            </a>
          ) : null}
          {tr.content ? (
            <Card className="prose prose-sm max-w-none dark:prose-invert">
              {/* Markdown sin HTML crudo: react-markdown no ejecuta HTML por defecto. */}
              <ReactMarkdown>{tr.content}</ReactMarkdown>
            </Card>
          ) : null}
          <Card className="space-y-4">
            <h2 className="text-lg font-semibold">{t('quiz')}</h2>
            <Quiz token={token} questions={tr.questions} passing={tr.passingScore} />
          </Card>
        </>
      )}
    </main>
  );
}
