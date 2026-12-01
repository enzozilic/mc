import 'server-only';
import { getCertificateByToken, getTrainingByToken, submitTrainingQuiz } from '@atalaya/core';
import { getSystemPrisma } from '@atalaya/db/unsafe';
import { storeGenerated } from './storage';

/** Capacitación por enlace único, sin sesión (la lógica de acceso vive en core). */
export const loadTraining = (token: string) => getTrainingByToken(getSystemPrisma(), token);

export const submitQuiz = (token: string, answers: Record<string, number>) =>
  submitTrainingQuiz(getSystemPrisma(), token, answers, (orgId, _name, pdf) =>
    storeGenerated(orgId, 'certificates', pdf, 'application/pdf'),
  );

export const loadCertificate = (token: string) => getCertificateByToken(getSystemPrisma(), token);
