import 'server-only';
import { z } from 'zod';
import { can, getCommandCenter, type RequestContext } from '@atalaya/core';

export const assistantConfig = () => ({
  url: process.env.AI_WORKER_URL ?? '',
  secret: process.env.AI_WORKER_SECRET ?? '',
});

export const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(4000),
      }),
    )
    .min(1)
    .max(20)
    .refine((m) => m[m.length - 1]!.role === 'user', 'last_message_must_be_user'),
});

/**
 * Instrucciones del asistente más un resumen del estado de la organización. Solo se
 * incluyen datos que el rol del usuario ya puede ver en el Centro de mando.
 */
export async function buildSystemPrompt(ctx: RequestContext, appName: string) {
  const lines = [
    `Eres el asistente de ${appName}, una plataforma de cumplimiento ISO/IEC 27001:2022 para pymes.`,
    'Responde en el idioma del usuario (por defecto, español de Chile), de forma breve, práctica y ordenada.',
    'Explica requisitos, controles del Anexo A, evidencias esperadas y buenas prácticas de seguridad de la información.',
    'Cuando sugieras una acción en la plataforma, nombra el módulo (Implementación, Documentos, Riesgos, Activos, Accesos, Tareas, Cumplimiento, etc.).',
    'Si no sabes algo o depende del auditor, dilo. No inventes cifras de la organización: usa solo el resumen de abajo.',
    'No eres asesoría legal. No pidas ni repitas contraseñas, llaves ni datos personales sensibles.',
    'Formato: Markdown simple (párrafos cortos, listas, **negritas**, tablas pequeñas si ayudan). Nunca uses LaTeX ni signos $: escribe símbolos directos como →, ×, ≤, ≥.',
  ];
  if (can(ctx.membership.role, 'commandCenter:read')) {
    try {
      const cc = await getCommandCenter(ctx);
      lines.push(
        '',
        'Resumen actual de la organización:',
        `- Cumplimiento de controles: ${cc.compliance.controls.percent} % (${cc.compliance.controls.compliant}/${cc.compliance.controls.applicable}); cláusulas: ${cc.compliance.clauses.percent} %.`,
        `- Implementación: ${cc.implementation.percent} % (${cc.implementation.done}/${cc.implementation.total} actividades).`,
        `- Documentos: ${cc.documents.approved} aprobados, ${cc.documents.expiring} por vencer, ${cc.documents.expired} vencidos, ${cc.documents.draft} en borrador.`,
        `- Tareas: ${cc.tasks.pending} pendientes, ${cc.tasks.overdue} vencidas, ${cc.tasks.urgent} urgentes.`,
        `- Matrices: activos incompletos ${cc.matrices.assets.incomplete} de ${cc.matrices.assets.total}; riesgos con residual alto ${cc.matrices.risks.highResidual}; accesos con observaciones ${cc.matrices.access.withIssues} de ${cc.matrices.access.total}.`,
      );
    } catch {
      // Sin resumen el asistente sigue funcionando con conocimiento general.
    }
  }
  return lines.join('\n');
}
