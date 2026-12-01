import type { RequestContext } from '../context';
import { requirePermission } from '../context';
import { can } from '../rbac';

export interface SearchHit {
  group: string;
  title: string;
  subtitle?: string;
  href: string;
}

/**
 * Búsqueda global en las entidades del tenant. En la Fase 1 cubre miembros;
 * cada fase registra aquí sus entidades (personas, activos, riesgos, documentos…).
 */
export async function searchEntities(
  ctx: RequestContext,
  rawQuery: string,
  limit = 8,
): Promise<SearchHit[]> {
  requirePermission(ctx, 'search:use');
  const q = rawQuery.trim().slice(0, 100);
  if (q.length < 2) return [];
  const hits: SearchHit[] = [];
  if (can(ctx.membership.role, 'members:read')) {
    const members = await ctx.db.run((tx) =>
      tx.membership.findMany({
        where: {
          OR: [
            { user: { name: { contains: q, mode: 'insensitive' } } },
            { user: { email: { contains: q, mode: 'insensitive' } } },
          ],
        },
        include: { user: { select: { name: true, email: true } } },
        take: limit,
      }),
    );
    for (const m of members) {
      hits.push({
        group: 'members',
        title: m.user.name ?? m.user.email,
        subtitle: m.user.email,
        href: '/settings/members',
      });
    }
  }
  return hits;
}
