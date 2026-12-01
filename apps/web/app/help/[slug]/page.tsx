import Link from 'next/link';
import { notFound } from 'next/navigation';
import Markdown from 'react-markdown';
import { getLocale } from 'next-intl/server';
import { getHelpArticle } from '@/lib/help';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const a = await getHelpArticle((await params).slug);
  return { title: a?.title ?? 'Ayuda' };
}

export default async function HelpArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = await getHelpArticle(slug, await getLocale());
  if (!article) notFound();
  return (
    <article className="space-y-4">
      <Link href="/help" className="text-sm text-primary hover:underline">
        ← Centro de ayuda
      </Link>
      <h1 className="text-2xl font-semibold">{article.title}</h1>
      <div className="space-y-3 text-sm leading-relaxed [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_ol]:list-decimal [&_ul]:list-disc [&_a]:text-primary [&_a]:underline">
        <Markdown>{article.body}</Markdown>
      </div>
    </article>
  );
}
