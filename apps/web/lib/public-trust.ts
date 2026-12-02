import 'server-only';
import { cache } from 'react';
import {
  getPublicTrustFile,
  getPublicTrustLogo,
  getPublicTrustReport,
  requestTrustAccess,
} from '@atalaya/core';
import { getSystemPrisma } from '@atalaya/db/unsafe';

/** Vista pública del reporte (sin sesión). La lógica de acceso y el DTO saneado viven en core. */
export const loadPublicTrust = cache(
  (slug: string, token: string | null, visitor: { ip: string | null; userAgent: string | null }) =>
    getPublicTrustReport(getSystemPrisma(), slug, token, visitor),
);

export const loadPublicTrustFile = (slug: string, documentId: string, token: string | null) =>
  getPublicTrustFile(getSystemPrisma(), slug, documentId, token);

export const loadPublicTrustLogo = (slug: string, token: string | null) =>
  getPublicTrustLogo(getSystemPrisma(), slug, token);

export const submitTrustAccessRequest = (slug: string, body: unknown, ip: string) =>
  requestTrustAccess(getSystemPrisma(), slug, body, { ip });
