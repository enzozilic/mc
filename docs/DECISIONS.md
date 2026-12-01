# Registro de decisiones

Cada entrada: contexto → decisión → alternativa descartada. Las marcadas **⚠ requiere tu confirmación** bloquean o condicionan una fase.

## D-01 · API en route handlers de Next.js, no NestJS

La especificación exige un solo dominio y una sola app. Toda la lógica vive en `packages/core`, así que un NestJS separado solo añadiría un despliegue más. Si más adelante hace falta una API pública grande, `core` se puede montar en otro servidor sin reescribir.

## D-02 · Aislamiento de tenant: extensión Prisma + RLS de Postgres ✅ aplicada

Ambas capas desde la Fase 1 (opción recomendada; aprobada con "avanza"). RLS obliga a que cada consulta corra dentro de una transacción con `SET LOCAL app.org_id`, lo que añade algo de complejidad y latencia, pero convierte un bug de aplicación en "cero filas" en lugar de una fuga de datos. Alternativa: solo extensión Prisma + tests, y RLS en la Fase 8.

## D-03 · Extracción de las normas en Python (`pdfplumber`)

`pdfplumber` da coordenadas por línea, lo que permite descartar encabezados y pies de página por posición en vez de por regex frágiles. La salida es JSON, y los tests de validación (93 controles, numeración continua, títulos iguales entre 27001 y 27002) corren en Vitest sobre el JSON, así CI no necesita Python. El script registra el SHA-256 del PDF de origen en cada JSON.

## D-04 · Los PDF de las normas no se versionan ✅ decidido

Decisión del propietario: los PDF (`docs/normas/*.pdf`) **nunca** se suben al repositorio, esté público o privado; están en `.gitignore`. Cada persona los coloca localmente en `docs/normas/` y ejecuta la extracción.

Como el repositorio es público, los JSON con el **texto completo** extraído (`packages/catalog/data/*.full.json`) también quedan fuera de git. Solo se versiona el índice con números y títulos de control. El seed falla con un mensaje claro si faltan los JSON completos, e indica cómo generarlos. CI valida la extracción solo cuando los PDF están disponibles (por ejemplo, como secreto o artefacto privado); si no, valida el índice versionado.

## D-05 · Rol `auditor` añadido

La especificación pide "acceso de auditor externo con solo lectura, limitado a Auditoría y con expiración". Se modela como un rol más (`auditor`) con `Membership.expiresAt` obligatorio, en vez de un mecanismo paralelo de tokens, para reutilizar auth, audit log y RBAC.

## D-06 · Catálogo en la Fase 1 vs Fase 2

El plan pone "seed del catálogo" en la Fase 1 y la extracción en la Fase 2. Resolución: en la Fase 1 se crean el esquema completo del catálogo y los registros `Framework`/`FrameworkVersion` (NMX, 27701, 42001, PCI DSS con sus variantes SAQ, SOC 2), sin requisitos. Las cláusulas y los 93 controles se cargan en la Fase 2 desde los JSON extraídos. Así nunca hay datos normativos escritos a mano.

## D-07 · RAG: búsqueda híbrida con FTS de Postgres + pgvector opcional

La API de Anthropic no ofrece embeddings. Se empieza con búsqueda de texto completo en español (`tsvector`) por tenant, que no requiere otro proveedor, y la columna `embedding` (pgvector) queda preparada para activar un proveedor de embeddings (p. ej. Voyage) con una variable de entorno. Toda consulta de recuperación filtra por `organizationId` dentro del cliente con alcance.

## D-08 · Outbox transaccional para eventos de dominio

Garantiza que un cambio y su recálculo de cumplimiento/tarea automática no se desincronicen si Redis cae.

## D-09 · Fechas

Se guardan en UTC (`timestamptz`); las fechas sin hora (ingreso, vencimiento) como `date`. Se muestran en la zona de la organización con formato `dd-mm-aaaa`.

## D-10 · IDs legibles de activos y riesgos

`A{n}-{año}` y `R{n}-{año}` con una secuencia por organización y año (tabla `OrgSequence`), asignada en transacción para evitar duplicados.

## D-11 · RLS mediante `SET LOCAL ROLE` en vez de un segundo usuario de BD

La app usa una sola cadena de conexión (rol propietario). Cada transacción de tenant baja a `atalaya_app` con `SET LOCAL ROLE`, que sí está sujeto a RLS. Ventajas: no hace falta gestionar una segunda contraseña ni pools separados; el worker y el seed (operaciones de sistema) usan el rol propietario sin bajar de rol. Requisito: el rol que ejecuta las migraciones debe poder crear roles (en docker-compose es superusuario).

## D-12 · `organizationId` explícito en los `create`

Los tipos de Prisma exigen `organizationId` en las entradas de creación. Se pasa explícitamente (`organizationId: ctx.organization.id`) en lugar de ocultarlo; la extensión verifica que coincida con el tenant del contexto y RLS lo vuelve a comprobar.

## D-13 · Token de invitación solo en el outbox, y se borra tras el envío

En `Invitation` se guarda únicamente el hash SHA-256. El token en claro viaja en el payload del evento `member.invited` para que el worker envíe el correo, y el worker lo elimina del payload después de enviarlo.

## D-14 · Versiones del stack

Next.js 16.4, React 19.3, Prisma 7.10 (la `latest` de npm es una RC de Prisma 8, descartada), Auth.js 5 beta 32 (la v5 sigue en beta; es la recomendada para App Router), Tailwind 4, Vitest 4, Playwright 1.63, TypeScript 5.9 (TS 7 nativo aún no es compatible con todo el ecosistema).

## D-15 · `packages/config` no se creó

ESLint, TypeScript base y Turborepo se configuran en la raíz (`eslint.config.mjs`, `tsconfig.base.json`); un paquete separado no aportaba nada con un solo conjunto de reglas.

## D-16 · `prisma migrate reset` y agentes de IA

Prisma 7 bloquea `migrate reset` cuando lo ejecuta un agente de IA sin consentimiento explícito. El README documenta `pnpm db:setup` (migraciones + seed, no destructivo) como arranque normal; `pnpm db:reset` sigue disponible para personas.

## D-17 · Campos de fecha nativos

Los formularios usan `<input type="date">`, que el navegador muestra según su idioma (p. ej. `mm/dd/yyyy` en un navegador en inglés). Todas las fechas **mostradas** por la app usan `dd-mm-aaaa` en la zona de la organización. Un selector de fecha propio con formato fijo queda para la Fase 8 (pulido/accesibilidad).

## D-18 · Títulos distintos entre la 27001 y la 27002 ⚠ requiere tu confirmación

La extracción muestra que la traducción NYCE **no usa los mismos títulos** en el Anexo A de la PROY-NMX-I-27001 y en la PROY-NMX-I-27002: 56 de los 93 controles difieren (p. ej. 6.1 «Investigación» vs «Chequeo», 8.15 «Inicios de sesión» vs «Bitácoras», 8.13 «Respaldos de la información» vs «Copia de seguridad de la información»). No es un error de extracción: el texto del PDF dice eso.

Decisión propuesta: el catálogo usa el título de la **27001** (Anexo A, normativo) y guarda el de la 27002 solo como referencia. El test «títulos iguales» compara títulos normalizados (sin mayúsculas, tildes ni puntuación) y solo admite las diferencias listadas una por una en `packages/catalog/data/nmx-title-divergences.json`; cualquier otra diferencia hace fallar CI. Esa lista está marcada «pendiente de revisión del propietario». Alternativa: usar el título de la 27002, más descriptivo en algunos casos.

## Evidencias derivadas (pendiente, Fase 2)

Aquí se listarán las evidencias con `derivada: true` para tu revisión.
