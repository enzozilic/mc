import 'server-only';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface HelpArticle {
  slug: string;
  title: string;
  summary: string;
  body: string;
}

const ROOT = join(process.cwd(), 'content/help');

function parse(slug: string, raw: string): HelpArticle {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const meta: Record<string, string> = {};
  if (m) {
    for (const line of m[1]!.split('\n')) {
      const i = line.indexOf(':');
      if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  }
  return {
    slug,
    title: meta.title ?? slug,
    summary: meta.summary ?? '',
    body: (m ? m[2] : raw)!.trim(),
  };
}

async function mdFiles(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir)).filter((f) => f.endsWith('.md'));
  } catch {
    return [];
  }
}

/** Artículos en español (idioma base) con la traducción del locale cuando existe. */
export async function listHelpArticles(locale = 'es'): Promise<HelpArticle[]> {
  const slugs = (await mdFiles(join(ROOT, 'es'))).map((f) => f.replace(/\.md$/, ''));
  const items = await Promise.all(slugs.map((s) => getHelpArticle(s, locale)));
  return items
    .filter((a): a is HelpArticle => a !== null)
    .sort((a, b) => a.title.localeCompare(b.title, 'es'));
}

export async function getHelpArticle(slug: string, locale = 'es'): Promise<HelpArticle | null> {
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  for (const dir of [join(ROOT, locale), join(ROOT, 'es')]) {
    try {
      return parse(slug, await readFile(join(dir, `${slug}.md`), 'utf8'));
    } catch {
      /* siguiente */
    }
  }
  return null;
}
