import { getLocale, getTranslations } from 'next-intl/server';
import { can, searchEntities } from '@atalaya/core';
import { withContext } from '@/lib/api';
import { listHelpArticles } from '@/lib/help';
import { ALL_ITEMS } from '@/lib/nav';

function normalize(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export const GET = withContext('search:use', async (req, ctx) => {
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 100);
  if (q.length < 2) return { results: [] };
  const nq = normalize(q);
  const [t, locale] = await Promise.all([getTranslations('nav.items'), getLocale()]);

  const modules = ALL_ITEMS.filter((i) => can(ctx.membership.role, i.permission))
    .filter((i) => normalize(t(i.key)).includes(nq))
    .slice(0, 5)
    .map((i) => ({ group: 'modules', title: t(i.key), href: i.href }));

  const entities = await searchEntities(ctx, q);

  const help = (await listHelpArticles(locale))
    .filter((a) => normalize(`${a.title} ${a.summary}`).includes(nq))
    .slice(0, 5)
    .map((a) => ({ group: 'help', title: a.title, subtitle: a.summary, href: `/help/${a.slug}` }));

  return { results: [...modules, ...entities, ...help] };
});
