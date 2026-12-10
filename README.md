# Panoptes

Plataforma SaaS multi-tenant de gestión de cumplimiento y ciberseguridad (GRC) para pymes.
Norma principal: **NMX-I-27001-NYCE-2022 (equivalente a ISO/IEC 27001:2022)**.

> El nombre es provisional y se configura con `APP_NAME`.

- Arquitectura y modelo de datos: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- Decisiones tomadas: [`docs/DECISIONS.md`](docs/DECISIONS.md)
- Plan y estado de la fase actual: [`docs/PLAN-FASE-1.md`](docs/PLAN-FASE-1.md)

## Requisitos

- Node.js 22 LTS y pnpm 10 (`corepack enable`)
- Docker con Docker Compose

## Puesta en marcha

```bash
cp .env.example .env
```

Genera `AUTH_SECRET` (por ejemplo con `openssl rand -base64 32`) y pégalo en `.env`.

```bash
docker compose up -d --wait
```

```bash
pnpm install
```

```bash
pnpm db:generate
```

```bash
pnpm db:setup
```

```bash
pnpm dev
```

- App: http://localhost:3000
- Correos de desarrollo (Mailpit): http://localhost:8025
- Consola de MinIO: http://localhost:9001

`pnpm dev` levanta la app web y el worker (colas y envío de correos).

### Usuarios de demostración

`pnpm db:setup` crea la organización **Demo SpA** con tres usuarios. Inicia sesión con su correo y abre el enlace que llega a Mailpit:

| Correo                    | Rol                         |
| ------------------------- | --------------------------- |
| `demo@atalaya.local`      | Propietario                 |
| `consultor@atalaya.local` | Consultor                   |
| `ventas@atalaya.local`    | Ventas (solo ve el Reporte) |

Para entrar con Google, define `AUTH_GOOGLE_ID` y `AUTH_GOOGLE_SECRET`.

## Scripts

| Script                         | Qué hace                                                                   |
| ------------------------------ | -------------------------------------------------------------------------- |
| `pnpm dev`                     | App web (puerto 3000) y worker                                             |
| `pnpm db:setup`                | Aplica migraciones y seed (no destructivo, idempotente)                    |
| `pnpm db:migrate`              | Solo migraciones                                                           |
| `pnpm db:seed`                 | Solo seed                                                                  |
| `pnpm db:reset`                | **Borra** la base de datos local y la recrea con el seed                   |
| `pnpm db:migrate:dev`          | Crea una migración nueva tras cambiar `schema.prisma`                      |
| `pnpm lint` / `pnpm typecheck` | ESLint y TypeScript en todo el monorepo                                    |
| `pnpm test`                    | Tests unitarios e integración (necesita Postgres; usa `TEST_DATABASE_URL`) |
| `pnpm e2e`                     | Tests end-to-end con Playwright (levanta web y worker en el puerto 3100)   |

> **E2E con `pnpm dev` abierto:** el worker de desarrollo compartiría la base y Redis con el de los tests y les "robaría" eventos (correos, recálculos). Usa una base y un índice de Redis propios:
>
> ```bash
> DATABASE_URL=postgresql://atalaya:atalaya@localhost:5432/atalaya_e2e REDIS_URL=redis://localhost:6379/1 pnpm db:setup
> ```
>
> ```bash
> DATABASE_URL=postgresql://atalaya:atalaya@localhost:5432/atalaya_e2e REDIS_URL=redis://localhost:6379/1 pnpm e2e
> ```

## Módulos

| Área                                  | Módulos                                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Gestión                               | Primeros pasos, Centro de mando, Implementación (7 pasos), Personal, Reporte de cumplimiento, Tareas, Cumplimiento  |
| Evidencias                            | Documentos, Activos, Riesgos, Accesos, Auditoría (paquete ZIP)                                                      |
| Monitoreo                             | Dominios (DNS/TLS/HTTP), Dispositivos (Bitdefender GravityZone o API de ingesta), Seguridad de apps (GitHub), Cloud |
| Ethical hacking / Entrenamiento / SOC | Pentesting, Capacitaciones (enlace único y certificado), Incidentes                                                 |
| Transversal                           | Notificaciones (campana y correo), Configuración (empresa, plan, miembros, integraciones, registro de auditoría)    |

Normas: NMX-I-27001-NYCE-2022 (catálogo extraído de los PDF, ver `docs/normas/README.md`). El estado de cada fase y sus decisiones están en `docs/PLAN-FASE-*.md` y `docs/DECISIONS.md`.

## Variables importantes

| Variable                                     | Para qué                                                                                                                                         |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `AUTH_SECRET`                                | Firma de sesiones (obligatoria)                                                                                                                  |
| `ENCRYPTION_KEY`                             | 32 bytes en base64 (`openssl rand -base64 32`): cifra las credenciales de integraciones (GitHub, GravityZone). Si cambia, hay que reconectarlas. |
| `STORAGE_DRIVER`                             | `s3` (por defecto, MinIO/S3) o `fs` (disco en `STORAGE_FS_DIR`; solo desarrollo y E2E)                                                           |
| `MAIL_PROVIDER`                              | `smtp`, `resend` o `file`                                                                                                                        |
| `DAILY_JOBS_CRON`                            | Job diario del worker (vencimientos, recordatorios, reescaneo, sincronizaciones). Por defecto `0 6 * * *`                                        |
| `OAUTH_*_CLIENT_ID/SECRET`, `AWS_PLATFORM_*` | Apps de cada proveedor para conectar integraciones con inicio de sesión; ver `docs/INTEGRACIONES.md`                                             |
| `RECOMPUTE_DEBOUNCE_MS`                      | Espera antes de recalcular cumplimiento tras una ráfaga de eventos (1500)                                                                        |

> Tras cambiar código de `packages/*` o `.env`, reinicia `pnpm dev`: Next no recarga siempre los paquetes del monorepo.

## Estructura

```
apps/web        Next.js: interfaz, API /api/v1, ayuda, reporte público
apps/worker     Worker BullMQ: outbox de eventos, correos y jobs
packages/core   Lógica de dominio: RBAC, servicios, motor de cumplimiento
packages/db     Esquema Prisma, migraciones (incl. RLS), cliente con alcance de tenant, seed
packages/catalog Catálogo normativo (índice versionado; texto completo local), plan de implementación, chequeos y capacitación base
packages/email  Proveedores de correo (SMTP, Resend, archivo) y plantillas
packages/ui     Componentes y tokens de la identidad visual
docs/           Arquitectura, decisiones, plan y normas de referencia
```

## Multi-tenancy

Todo dato pertenece a una organización. El código de aplicación accede a la base solo con
`forTenant(...)`/`ctx.db`, que filtra por organización **y** ejecuta cada transacción con
row-level security de PostgreSQL. Si añades un modelo con `organizationId`:

1. Añádelo a `TENANT_MODELS` en `packages/db/src/tenant-models.ts`.
2. Crea la migración del modelo con `pnpm db:migrate:dev`.
3. Crea una migración con su política: copia el bloque del modelo que imprime `pnpm --filter @atalaya/db rls:sql`.

Los tests `tenant-models` y `rls` fallan si te saltas alguno de estos pasos.

## Normas de referencia

Los PDF de la NMX van en `docs/normas/` (ver `docs/normas/README.md`). No se versionan nunca
(ver `docs/DECISIONS.md` D-04).
