# Fase 3 · Registros del SGSI

> **Estado: implementada.**

| Módulo              | Qué hace                                                                                                                                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Personal (`/staff`) | Alta manual, importación CSV con vista previa y errores por línea (todo o nada; actualiza por correo), departamentos, baja con fecha. La baja emite `person.terminated` y deja los accesos activos como «bajas incompletas». |
| Activos (`/assets`) | Código `A{n}-{año}` (D-10), tipo, clasificación, criticidad y dueño; marca las brechas de cada fila. Versiones de la matriz, comparación con la actual y CSV.                                                                |
| Riesgos (`/risks`)  | Código `R{n}-{año}`, activos y tipos de activo, impacto × probabilidad inherente y residual con niveles según la matriz configurada, tratamiento, plan, responsable, fecha y controles del Anexo A.                          |
| Accesos (`/access`) | Persona × sistema × rol con evidencia de alta y de revocación; detecta bajas incompletas y evidencia faltante. Campañas de revisión (revisor = dueño del sistema; confirmar o revocar; no se cierran con pendientes).        |
| Configuración       | Tipos de activo y escala/umbrales de la matriz de riesgos (`/settings/assets`); aplicaciones en la matriz de accesos (`/settings/access`).                                                                                   |
| Cumplimiento        | 10 evidencias de matriz (ver DECISIONS «Evidencias derivadas»).                                                                                                                                                              |

Código: reglas puras en `packages/core/src/registers/rules.ts`, servicios en `packages/core/src/services/registers.ts`, tests en `packages/core/test/registers.test.ts` y `e2e/phase3-registers.spec.ts`.

## Pendiente (otras fases)

- Tareas automáticas por bajas incompletas, accesos sin evidencia y campañas vencidas (Fase 4, módulo Tareas).
- Sincronización de personal con Google Workspace / Microsoft 365 (Fase 5, Integraciones).
- Importación/exportación XLSX (D-23) y catálogo de riesgos sugeridos por tipo de activo.
