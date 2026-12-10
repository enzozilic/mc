import { Queue, Worker } from 'bullmq';
import { getSystemPrisma } from '@atalaya/db/unsafe';
import { createMailProvider } from '@atalaya/email';
import { claimPendingEvents, type ClaimedEvent } from './relay';
import { handleDomainEvent } from './handlers';
import { runDailyJobs } from './jobs';
import { recomputeCompliance, scanDomain, syncAutomatedTasks } from '@atalaya/core';
import { forTenant } from '@atalaya/db';

const QUEUE = 'domain-events';
const JOBS_QUEUE = 'scheduled-jobs';
const COMPLIANCE_QUEUE = 'compliance';
const SCANS_QUEUE = 'scans';
/** Espera tras el último evento de una ráfaga antes de recalcular. */
const RECOMPUTE_DEBOUNCE_MS = Number(process.env.RECOMPUTE_DEBOUNCE_MS ?? 1500);
const POLL_MS = Number(process.env.OUTBOX_POLL_MS ?? 2000);

/** Opciones de ioredis desde REDIS_URL (incluye usuario, índice de base `/N` y TLS con `rediss://`). */
export function redisConnection(raw = process.env.REDIS_URL ?? 'redis://localhost:6379') {
  const url = new URL(raw);
  const db = Number(url.pathname.replace(/^\//, '') || 0);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username ? decodeURIComponent(url.username) : undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
    db: Number.isInteger(db) && db >= 0 ? db : 0,
    ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
    maxRetriesPerRequest: null,
  };
}

/**
 * Prefijo de las colas por base de datos: así dos workers que comparten Redis
 * (p. ej. desarrollo y E2E en local) no se roban eventos de otra base.
 * QUEUE_PREFIX lo fija explícitamente.
 */
export function queuePrefix(
  explicit = process.env.QUEUE_PREFIX,
  databaseUrl = process.env.DATABASE_URL,
): string {
  if (explicit) return explicit;
  let db = '';
  try {
    db = databaseUrl ? new URL(databaseUrl).pathname.replace(/^\//, '') : '';
  } catch {
    db = '';
  }
  return db ? `bull:${db}` : 'bull';
}

async function main() {
  const prisma = getSystemPrisma();
  const connection = redisConnection();
  const prefix = queuePrefix();
  const queue = new Queue<ClaimedEvent>(QUEUE, { connection, prefix });
  const compliance = new Queue<{ organizationId: string }>(COMPLIANCE_QUEUE, {
    connection,
    prefix,
  });
  const scans = new Queue<{ organizationId: string; domainId: string }>(SCANS_QUEUE, {
    connection,
    prefix,
  });
  const deps = {
    scheduleDomainScan: async (organizationId: string, domainId: string) => {
      await scans.add(
        'scan',
        { organizationId, domainId },
        { jobId: `scan-${domainId}-${Date.now()}`, attempts: 2, removeOnComplete: 100 },
      );
    },
    scheduleRecompute: async (organizationId: string) => {
      // Debounce de BullMQ: reemplaza el job retrasado de la misma organización.
      await compliance.add(
        'recompute',
        { organizationId },
        {
          delay: RECOMPUTE_DEBOUNCE_MS,
          deduplication: {
            id: `recompute:${organizationId}`,
            ttl: RECOMPUTE_DEBOUNCE_MS,
            extend: true,
            replace: true,
          },
          removeOnComplete: 100,
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
        },
      );
    },
    prisma,
    mail: createMailProvider(),
    appUrl: process.env.APP_URL ?? 'http://localhost:3000',
    appName: process.env.APP_NAME ?? 'Panoptes',
  };

  const worker = new Worker<ClaimedEvent>(QUEUE, async (job) => handleDomainEvent(job.data, deps), {
    connection,
    prefix,
    concurrency: 5,
  });
  worker.on('failed', async (job, err) => {
    console.error(`[worker] ${job?.name} falló:`, err.message);
    if (job)
      await prisma.domainEvent
        .update({ where: { id: job.data.id }, data: { lastError: err.message } })
        .catch(() => {});
  });

  let stopped = false;
  const tick = async () => {
    if (stopped) return;
    try {
      const events = await claimPendingEvents(prisma);
      for (const e of events) {
        await queue.add(e.type, e, {
          jobId: e.id,
          attempts: 5,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 1000,
        });
      }
    } catch (err) {
      console.error('[worker] error en relay del outbox:', (err as Error).message);
    }
    setTimeout(tick, POLL_MS);
  };
  void tick();

  // Jobs diarios (vencimiento de documentos + recálculo completo de cumplimiento).
  // Programados con BullMQ para que solo un worker los ejecute aunque haya varios.
  const jobs = new Queue(JOBS_QUEUE, { connection, prefix });
  await jobs.upsertJobScheduler(
    'daily',
    { pattern: process.env.DAILY_JOBS_CRON ?? '0 6 * * *' },
    { name: 'daily' },
  );
  const complianceWorker = new Worker<{ organizationId: string }>(
    COMPLIANCE_QUEUE,
    async (job) => {
      const db = forTenant({ organizationId: job.data.organizationId }, prisma);
      await recomputeCompliance(db, job.data.organizationId);
      await syncAutomatedTasks(db, job.data.organizationId);
    },
    { connection, prefix, concurrency: 2 },
  );
  const scansWorker = new Worker<{ organizationId: string; domainId: string }>(
    SCANS_QUEUE,
    async (job) =>
      scanDomain(forTenant({ organizationId: job.data.organizationId }, prisma), job.data.domainId),
    { connection, prefix, concurrency: 3 },
  );
  const jobsWorker = new Worker(JOBS_QUEUE, async () => runDailyJobs(prisma), {
    connection,
    prefix,
  });
  console.log(`[worker] escuchando outbox cada ${POLL_MS} ms (cola ${QUEUE})`);

  const shutdown = async () => {
    stopped = true;
    await worker.close();
    await jobsWorker.close();
    await complianceWorker.close();
    await scansWorker.close();
    await scans.close();
    await compliance.close();
    await jobs.close();
    await queue.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (process.env.VITEST === undefined) void main();
