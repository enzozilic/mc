# Fase 4 · Operación del SGSI

> **Estado: implementada.**

| Módulo                              | Qué hace                                                                                                                                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tareas (`/tasks`)                   | Manuales (crear, editar, completar, reabrir, borrar) y automáticas (D-24). Filtros por estado, categoría y «mis tareas» en la URL. Vencidas primero, luego por prioridad y fecha. Reglas de asignación por categoría. |
| Primeros pasos (`/onboarding`)      | 16 pasos en 5 bloques; 15 se marcan solos al ocurrir el hecho (y quedan guardados como `auto`), todos admiten «Marcar como completado». Avance por pasos y por bloques.                                               |
| Centro de mando (`/command-center`) | Cumplimiento e implementación desde los mismos servicios que sus módulos (un test verifica que coinciden), documentos por estado, tareas, matrices incompletas, equipo, superficie de ataque y normas contratadas.    |
| Empresa (`/settings/company`)       | Nombre, zona horaria (todas las fechas se muestran en ella), logo (imagen validada por contenido) y comité de seguridad (solo personas activas).                                                                      |
| Plan (`/settings/plan`)             | Plan, uso frente a límites (dominios, integraciones) y normas contratadas; «Contáctanos» registra un `Lead` por norma.                                                                                                |

Código: `packages/core/src/tasks/automation.ts`, `packages/core/src/onboarding/steps.ts`, `packages/core/src/services/workspace.ts`; tests en `packages/core/test/workspace.test.ts` y `e2e/phase4-workspace.spec.ts`.

## Pendiente (otras fases)

- Tareas automáticas del monitoreo (chequeos fallidos), capacitaciones e incidentes: llegan con sus módulos.
- Notificaciones in-app/correo al asignar tareas (Fase 8).
- Normas mapeadas en el Centro de mando («% parcial por controles compartidos»): faltan los datos de mapeo de PCI/SOC 2/27701/42001.
