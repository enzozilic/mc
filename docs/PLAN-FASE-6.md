# Fase 6 · Reporte de cumplimiento y Auditoría

> **Estado: implementada.**

| Módulo                          | Qué hace                                                                                                                                                                                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reporte (`/trust-report`)       | Perfil público, normas contratadas a mostrar, documentos aprobados con visibilidad (pública, a solicitud, con NDA), medidas de seguridad por categoría, preguntas frecuentes y publicar/despublicar. Ventas puede compartir, no editar. |
| Página pública (`/trust/:slug`) | Sin sesión: perfil, % y estado por control (solo códigos y títulos), documentos, medidas y FAQ (D-29).                                                                                                                                  |
| Enlaces compartidos             | Vencen en 24 h, 7 días o nunca; destinatarios opcionales; se muestran una vez; contador de visitas; revocables.                                                                                                                         |
| Auditoría (`/audit`)            | Cada cláusula y control con todas sus evidencias (tipo, fuente, derivada, estado, documentos y chequeos que la respaldan), filtro «solo con brechas» y exportación ZIP (D-30). Accesible al rol `auditor` con vencimiento.              |

Código: `packages/core/src/services/{trust,trust-public,audit-view}.ts`, `packages/core/src/lib/zip.ts`; tests en `packages/core/test/trust-audit.test.ts` y `e2e/phase6-trust-audit.spec.ts`.

## Pendiente

- «Solicitar acceso» envía hoy un correo al contacto de la empresa; un flujo con aprobación y NDA firmado dentro de la app queda para más adelante.
- Normas mapeadas (PCI, SOC 2…) en el reporte: faltan los datos de mapeo.
