# Fase 2 · Catálogo normativo + núcleo SGSI

> **Estado: en curso.** Lo hecho y lo pendiente, al final.

## Alcance

1. Extracción de la PROY-NMX-I-27001/27002-NYCE-2022 y tests de validación.
2. Implementación: 7 fases y 30 actividades con el flujo de 7 pasos.
3. Documentos: versiones, aprobación, vigencia y «mantener documentación».
4. Motor de cumplimiento y Declaración de Aplicabilidad.

## Hecho

| Pieza                                                                                                                                         | Dónde                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `scripts/extract-normas.py` (pdfplumber; encabezados/pies por coordenadas; SHA-256 del PDF)                                                   | `scripts/`, `docs/normas/README.md`                                        |
| Índice versionado (`nmx-index.json`) y `*.full.json` locales (D-04)                                                                           | `packages/catalog/data/`                                                   |
| Tests: 93 controles, numeración continua, títulos 27001 = 27002 salvo divergencias revisadas (D-18), sin texto normativo en el índice         | `packages/catalog/test/nmx.test.ts`                                        |
| Plan de implementación que cubre los 93 controles y todas las cláusulas hoja                                                                  | `packages/catalog/src/implementation.ts`                                   |
| Seed del catálogo (D-19, D-20)                                                                                                                | `packages/db/src/seed/catalog.ts`                                          |
| Máquina de estados de 7 pasos, `activityProgress()`                                                                                           | `packages/core/src/implementation/workflow.ts`                             |
| Vigencia de documentos                                                                                                                        | `packages/core/src/documents/lifecycle.ts`                                 |
| Motor de cumplimiento (`evaluateEvidence`, `evaluateControl`, `complianceScore`, normas mapeadas)                                             | `packages/core/src/compliance/engine.ts`                                   |
| Servicios con RBAC, audit log y outbox                                                                                                        | `packages/core/src/services/{implementation,documents,compliance,jobs}.ts` |
| Worker: recálculo por evento y job diario de vencimientos (`DAILY_JOBS_CRON`, por defecto 06:00)                                              | `apps/worker/src/`                                                         |
| API `/api/v1/activities/*`, `/documents/*`, `/controls/*`, `/compliance/recompute`; subida a S3 con tipo detectado por contenido (25 MB máx.) | `apps/web/app/api/v1/`, `apps/web/lib/storage.ts`                          |
| Pantallas Implementación (+ detalle), Documentos (+ detalle) y Cumplimiento con SoA                                                           | `apps/web/app/(app)/`                                                      |

## Pendiente

- Revisar D-18 (títulos) y las evidencias derivadas (DECISIONS).
- Tareas automáticas y notificaciones por documentos por vencer (necesitan el módulo Tareas).
- Comentarios en actividades, asignación de responsable desde la UI (el servicio y la API ya existen).
- Exportar la Declaración de Aplicabilidad.
- E2E del flujo completo con subida real (MinIO: ver nota abajo).
- Mapeo de normas secundarias (PCI, SOC 2…): el motor ya lo soporta (`deriveMappedStatus`), faltan los datos.

**Nota:** las imágenes `minio/minio` y `minio/mc` de `docker-compose.yml` ya no se pueden descargar de Docker Hub; hay que cambiar a otra imagen compatible con S3.
