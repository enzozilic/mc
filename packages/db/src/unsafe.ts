/**
 * Acceso sin alcance de tenant (rol propietario, sin RLS).
 * Permitido solo en: Auth.js, worker, seed, tests y servicios de plataforma
 * explícitos (aceptar invitación, crear organización). ESLint lo restringe.
 */
export { getSystemPrisma, createPrismaClient } from './client';
export type { SystemPrisma } from './client';
export { PrismaClient } from './generated/prisma/client';
