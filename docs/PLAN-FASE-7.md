# Fase 7 · Capacitaciones, Incidentes y Pentesting

> **Estado: implementada.**

| Módulo                             | Qué hace                                                                                                                                                                                                        |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Capacitaciones (`/trainings`)      | Catálogo (base propia + capacitaciones de la organización con texto o video y cuestionario), campañas a todo el personal o por departamento, enlace único por correo, progreso por campaña, reenvío del enlace. |
| Capacitación pública (`/t/:token`) | Sin cuenta: contenido, cuestionario corregido en el servidor, reintentos y certificado PDF al aprobar (D-33).                                                                                                   |
| Incidentes (`/incidents`)          | Alta manual o por ingesta (`POST /api/v1/ingest/incidents` con token), severidad, categoría, activos, responsable, línea de tiempo con notas y cierre con lecciones aprendidas (D-34).                          |
| Pentesting (`/pentesting`)         | Proyectos con alcance, proveedor, fechas, estado e informe; hallazgos con CVSS, vector, activo y remediación (incluido re-test).                                                                                |
| Cumplimiento y Tareas              | 6 evidencias nuevas y tareas automáticas de capacitaciones vencidas, hallazgos abiertos e incidentes sin responsable.                                                                                           |

También en esta fase: GravityZone en segundo plano, cifrado «sin dato» y usuario editable en Dispositivos (D-32).

Código: `packages/core/src/operations/rules.ts`, `packages/core/src/lib/pdf.ts`, `packages/core/src/services/{operations,training-public}.ts`; tests en `packages/core/test/operations.test.ts` y `e2e/phase7-operations.spec.ts`.

## Pendiente (Fase 8)

- Recordatorios automáticos de capacitaciones pendientes (hoy: «Reenviar enlace») y campañas recurrentes (`recurrence`).
- Notificaciones in-app y por correo (tareas asignadas, incidentes críticos).
