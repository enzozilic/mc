# Plan — Fase 1: Base

> **Estado: implementada.** Resumen del resultado al final del documento.

Objetivo: un monorepo que levanta con `docker compose up` + `pnpm dev`, con login, organizaciones, miembros y roles, el layout completo de navegación, audit log, aislamiento por tenant probado y el esquema completo de la BD migrado.

## Entregables

### 1. Monorepo y herramientas

- pnpm workspaces + Turborepo; `apps/web`, `apps/worker`, `packages/{core,db,catalog,email,ui}` (los demás paquetes se crean en su fase; `config` se descartó, ver D-15).
- TypeScript estricto, ESLint (incluye regla que prohíbe importar el cliente Prisma crudo), Prettier.
- Scripts raíz: `dev`, `build`, `lint`, `typecheck`, `test`, `db:migrate`, `db:seed`, `db:setup`, `db:reset`.
- CI en GitHub Actions: lint + typecheck + tests con servicio Postgres.

### 2. Infraestructura local

- `docker-compose.yml`: `pgvector/pgvector:pg16`, Redis 7, MinIO (+ creación del bucket), Mailpit.
- `.env.example` documentado; nada de secretos en el repo.

### 3. Base de datos

- `schema.prisma` con **todo** el modelo de `ARCHITECTURE.md` (tablas de fases futuras incluidas, para no reescribir relaciones), primera migración y políticas RLS (si se aprueba D-02).
- `forTenant(orgId)` + `withSystem()` para jobs; registro de modelos tenant.
- Seed: plataforma (planes), `Framework`/`FrameworkVersion` de las 5 normas (sin requisitos, D-06), organización "Demo SpA" con un `owner` de demostración y las 6 áreas. El resto del seed llega con cada módulo.

### 4. Autenticación y organizaciones

- Auth.js v5: magic link (correo vía Mailpit en local) y Google OAuth (opcional por env).
- Alta: el primer login sin membresías crea una organización (nombre + zona horaria).
- Selector de organización en el menú de usuario (cookie `org`), `getRequestContext()`.
- `lastSeenAt` actualizado como máximo una vez por hora.

### 5. Miembros y roles (`/settings/members`)

- Invitar por email con rol, reenviar, revocar; aceptar invitación.
- Cambiar rol, desactivar, ver último acceso. Reglas: siempre al menos un `owner`; un `admin` no puede promover a `owner`.
- Matriz RBAC (`permissions.ts`) + helpers `requirePermission` (servidor) y `can()` (cliente) con motivo para tooltips.

### 6. Layout y navegación

- Menú lateral plegable (« / »), colapsable a iconos, 2 accesos directos + 6 grupos en acordeón (uno abierto a la vez), estado recordado por usuario.
- Barra superior: buscador global (UI + endpoint esqueleto), ayuda (?), engranaje, menú de usuario.
- Botones flotantes (asistente IA y soporte) como marcadores; el de soporte se oculta si no hay `SUPPORT_WIDGET_*`.
- Página "en construcción" con estado vacío y CTA para cada módulo aún no implementado; enlace "¿Cómo utilizar el módulo?" a `/help/:slug`.
- Identidad visual propia: tokens de color/tipografía en `packages/ui`, `APP_NAME` configurable, modo claro/oscuro.
- i18n con `next-intl` (`es` por defecto, `en`), formato de fecha `dd-mm-aaaa` en la zona de la organización.
- Cabeceras de seguridad propias (HSTS, CSP con nonce, etc.).

### 7. Audit log

- `audit()` dentro de la misma transacción que el cambio; outbox `DomainEvent` creado (relay en el worker).
- Visor básico en `/settings/audit-log` (filtros por entidad, actor y fecha) para `owner`/`admin`.

### 8. Worker

- Proceso BullMQ con relay del outbox y un job de ejemplo (envío de emails de invitación).

## Tests de la fase

- Unidad: matriz RBAC, reglas de membresía (último owner), formateo de fechas/zonas.
- Integración (Postgres real): **aislamiento de tenant sobre todos los modelos tenant**, RLS, invitaciones, audit log en transacción.
- e2e Playwright (humo): login por magic link leyendo Mailpit → crear organización → invitar miembro → el menú y las rutas responden.

## Criterios de salida

- `docker compose up -d && pnpm i && pnpm db:setup && pnpm dev` funciona en limpio en menos de 5 min (ver D-16).
- `pnpm lint && pnpm typecheck && pnpm test` en verde.
- README y ARCHITECTURE actualizados; commit "feat: fase 1 — base".

## Fuera de alcance (fases siguientes)

Extracción y carga de requisitos NMX (Fase 2), y todos los módulos funcionales.

## Resultado

| Entregable                                                                                                  | Estado                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Monorepo pnpm + Turborepo, TS estricto, ESLint, Prettier                                                    | ✅                                                                                                                           |
| docker-compose (Postgres+pgvector, Redis, MinIO, Mailpit)                                                   | ✅ escrito y validado con `docker compose config`; no se pudo levantar en el entorno de desarrollo (Docker Hub devolvió 429) |
| Esquema completo + migración inicial + RLS                                                                  | ✅ 83 modelos; 65 tablas de tenant + `Organization` con política RLS                                                         |
| Seed: planes, 5 normas (13 versiones, incl. 9 variantes SAQ de PCI DSS), Demo SpA con 3 usuarios y 6 áreas  | ✅                                                                                                                           |
| Auth.js: enlace mágico (proveedor de correo propio) + Google opcional; sesiones en BD                       | ✅                                                                                                                           |
| Crear organización, selector de organización                                                                | ✅                                                                                                                           |
| Miembros: invitar, reenviar, revocar, aceptar, cambiar rol, desactivar, último acceso, aviso de 90 días     | ✅                                                                                                                           |
| RBAC declarativo + botones deshabilitados con motivo                                                        | ✅                                                                                                                           |
| Layout: menú lateral plegable con acordeón, barra superior (buscador, ayuda, engranaje, usuario), flotantes | ✅                                                                                                                           |
| Página por módulo con "¿Cómo utilizar el módulo?" y 26 artículos de ayuda                                   | ✅                                                                                                                           |
| i18n es/en con test de paridad de claves                                                                    | ✅                                                                                                                           |
| Cabeceras de seguridad propias (CSP con nonce, HSTS bajo HTTPS…)                                            | ✅                                                                                                                           |
| Audit log transaccional + visor con filtros                                                                 | ✅                                                                                                                           |
| Outbox + worker BullMQ (correo de invitación)                                                               | ✅                                                                                                                           |
| Rate limiting con Redis (login y API de escritura)                                                          | ✅                                                                                                                           |
| CI (lint, typecheck, tests, build, e2e)                                                                     | ✅ escrito; se ejecutará en el primer push                                                                                   |

Tests: 12 (db) + 24 (core) + 3 (email) + 1 (worker) + 16 (web) unitarios/integración y 5 e2e, todos en verde.
