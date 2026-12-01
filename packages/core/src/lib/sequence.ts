/**
 * Como Promise.all, pero espera las consultas una tras otra. Dentro de una
 * transacción el cliente pg ejecuta una sola consulta a la vez (y pg@9 dejará de
 * encolarlas). Funciona porque las consultas de Prisma son perezosas: no se
 * ejecutan hasta que se espera su resultado.
 */
export async function inSequence<T extends readonly unknown[]>(
  queries: readonly [...{ [K in keyof T]: PromiseLike<T[K]> }],
): Promise<T> {
  const out: unknown[] = [];
  for (const q of queries) out.push(await q);
  return out as unknown as T;
}
