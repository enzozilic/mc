/**
 * Capacitación pública por enlace único (`/t/:token`), sin cuenta.
 *
 * Usa el cliente sin alcance: el token (con hash) identifica la asignación y de
 * ella sale la organización. Las preguntas se envían SIN la respuesta correcta y la
 * corrección ocurre en el servidor.
 */
import { createHash } from 'node:crypto';
import type { SystemPrisma } from '@atalaya/db/unsafe';
import { gradeQuiz } from '../operations/rules';
import { trainingCertificatePdf } from '../lib/pdf';
import { formatDate } from '../lib/dates';
import { hashShareToken } from './trust';

const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;

async function findAssignment(prisma: SystemPrisma, token: string) {
  if (!TOKEN.test(token)) return null;
  return prisma.trainingAssignment.findUnique({
    where: { tokenHash: hashShareToken(token) },
    include: {
      person: { select: { firstName: true, lastName: true, status: true } },
      campaign: {
        include: {
          organization: { select: { name: true, timezone: true } },
          training: { include: { questions: { orderBy: { sortOrder: 'asc' } } } },
        },
      },
    },
  });
}

export async function getTrainingByToken(prisma: SystemPrisma, token: string) {
  const a = await findAssignment(prisma, token);
  if (!a || a.person.status !== 'active') return null;
  if (a.status === 'pending' || a.status === 'sent') {
    await prisma.trainingAssignment.update({ where: { id: a.id }, data: { status: 'started' } });
  }
  const t = a.campaign.training;
  return {
    personFirstName: a.person.firstName,
    organizationName: a.campaign.organization.name,
    title: t.title,
    description: t.description,
    contentType: t.contentType,
    content: t.content,
    videoUrl: t.videoUrl,
    passingScore: t.passingScore,
    dueAt: a.campaign.dueAt,
    status: a.status === 'pending' || a.status === 'sent' ? 'started' : a.status,
    score: a.score,
    hasCertificate: Boolean(a.certificateFileId),
    // Sin `correctIndex`: la respuesta correcta nunca sale del servidor.
    questions: t.questions.map((q) => ({
      id: q.id,
      question: q.question,
      options: q.options as string[],
    })),
  };
}

export type StoreCertificate = (
  organizationId: string,
  fileName: string,
  pdf: Uint8Array,
) => Promise<{
  storageKey: string;
  sizeBytes: number;
  sha256: string;
}>;

/**
 * Corrige y registra el intento. Si aprueba, genera el certificado PDF (evidencia).
 * Se puede reintentar mientras no esté aprobada.
 */
export async function submitTrainingQuiz(
  prisma: SystemPrisma,
  token: string,
  answers: Record<string, number>,
  storeCertificate: StoreCertificate,
  now = new Date(),
) {
  const a = await findAssignment(prisma, token);
  if (!a || a.person.status !== 'active') return null;
  if (a.status === 'passed')
    return { already: true, passed: true, score: a.score ?? 100, correct: 0, total: 0 };
  const t = a.campaign.training;
  const result = gradeQuiz(
    t.questions.map((q) => ({
      id: q.id,
      correctIndex: q.correctIndex,
      options: q.options as string[],
    })),
    answers,
    t.passingScore,
  );
  const organizationId = a.organizationId;
  let certificateFileId: string | null = null;
  if (result.passed) {
    const personName = `${a.person.firstName} ${a.person.lastName}`;
    const code = createHash('sha256')
      .update(`${a.id}:${now.toISOString()}`)
      .digest('hex')
      .slice(0, 12)
      .toUpperCase();
    const pdf = trainingCertificatePdf({
      personName,
      trainingTitle: t.title,
      organizationName: a.campaign.organization.name,
      score: result.score,
      completedOn: formatDate(now, a.campaign.organization.timezone),
      verificationCode: code,
    });
    const fileName = `certificado-${personName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`;
    const stored = await storeCertificate(organizationId, fileName, pdf);
    const file = await prisma.file.create({
      data: {
        organizationId,
        storageKey: stored.storageKey,
        fileName,
        mimeType: 'application/pdf',
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
      },
    });
    certificateFileId = file.id;
  }
  await prisma.$transaction([
    prisma.trainingAssignment.update({
      where: { id: a.id },
      data: {
        status: result.passed ? 'passed' : 'failed',
        score: result.score,
        completedAt: result.passed ? now : null,
        ...(certificateFileId ? { certificateFileId } : {}),
      },
    }),
    prisma.auditLog.create({
      data: {
        organizationId,
        actorType: 'system',
        action: result.passed ? 'training.passed' : 'training.failed',
        entityType: 'TrainingAssignment',
        entityId: a.id,
        after: { score: result.score },
      },
    }),
    prisma.domainEvent.create({
      data: { organizationId, type: 'register.changed', payload: { matrix: 'trainings' } },
    }),
  ]);
  return { already: false, ...result };
}

export async function getCertificateByToken(prisma: SystemPrisma, token: string) {
  const a = await findAssignment(prisma, token);
  if (!a?.certificateFileId || a.status !== 'passed') return null;
  return prisma.file.findFirst({
    where: { id: a.certificateFileId, organizationId: a.organizationId },
  });
}
