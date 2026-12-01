import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client';

export function createPrismaClient(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('DATABASE_URL no está definida');
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    log: process.env.PRISMA_LOG === '1' ? ['query', 'warn', 'error'] : ['warn', 'error'],
  });
}

export type SystemPrisma = ReturnType<typeof createPrismaClient>;

const globalForPrisma = globalThis as unknown as { __atalayaPrisma?: SystemPrisma };

/** Cliente de sistema (rol propietario, sin RLS). Solo vía `@atalaya/db/unsafe`. */
export function getSystemPrisma(): SystemPrisma {
  globalForPrisma.__atalayaPrisma ??= createPrismaClient();
  return globalForPrisma.__atalayaPrisma;
}
