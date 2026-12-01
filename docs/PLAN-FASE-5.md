# Fase 5 · Monitoreo e Integraciones

> **Estado: implementada** (conectores de terceros salvo GitHub pendientes, D-26).

| Módulo                                   | Qué hace                                                                                                                                                                                                                                     |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dominios (`/monitoring/domains`)         | 9 chequeos reales: certificado TLS válido y sin vencer en 30 días, HSTS, X-Content-Type-Options, CSP, protección contra clickjacking, SPF, DMARC y DKIM. Protección SSRF (D-27). Límite del plan.                                            |
| Dispositivos (`/monitoring/devices`)     | Inventario por API de ingesta (`POST /api/v1/ingest/devices`, `Authorization: Bearer atl_dev_…`), alta manual y 4 chequeos por equipo (cifrado, antimalware, actualizaciones, bloqueo). Tokens con hash, visibles una sola vez y revocables. |
| Seguridad de apps / Cloud                | Resultados de los chequeos de cada integración conectada.                                                                                                                                                                                    |
| Integraciones (`/settings/integrations`) | Conectar (valida las credenciales ejecutando los chequeos), sincronizar y desconectar. GitHub y Bitdefender GravityZone disponibles; los demás «Próximamente». Credenciales cifradas.                                                        |
| Cumplimiento y Tareas                    | Evidencias `check` por control y tareas automáticas por cada falla (D-28).                                                                                                                                                                   |

Worker: cola `scans` (escaneo al agregar un dominio) y job diario que reescanea dominios y sincroniza integraciones.

Código: `packages/core/src/monitoring/`, `packages/core/src/services/monitoring.ts`, `packages/catalog/src/checks.ts`; tests en `packages/core/test/monitoring.test.ts` (sin red: DNS, TLS, HTTP y GitHub inyectados) y `e2e/phase5-monitoring.spec.ts`.

## Pendiente

- Conectores de Google Workspace, Microsoft 365, Slack, Jira, AWS, Azure y GCP (D-26).
- Programación de escaneos por dominio (`ScanSchedule`): hoy todos se escanean a diario.
- Selectores DKIM configurables por dominio.
