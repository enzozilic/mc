# Registro de decisiones

Cada entrada: contexto → decisión → alternativa descartada. Las marcadas **⚠ requiere tu confirmación** bloquean o condicionan una fase.

## D-01 · API en route handlers de Next.js, no NestJS
La especificación exige un solo dominio y una sola app. Toda la lógica vive en `packages/core`, así que un NestJS separado solo añadiría un despliegue más. Si más adelante hace falta una API pública grande, `core` se puede montar en otro servidor sin reescribir.

## D-02 · Aislamiento de tenant: extensión Prisma + RLS de Postgres ⚠ requiere tu confirmación
Recomendado: ambas capas desde la Fase 1. RLS obliga a que cada consulta corra dentro de una transacción con `SET LOCAL app.org_id`, lo que añade algo de complejidad y latencia, pero convierte un bug de aplicación en "cero filas" en lugar de una fuga de datos. Alternativa: solo extensión Prisma + tests, y RLS en la Fase 8.

## D-03 · Extracción de las normas en Python (`pdfplumber`)
`pdfplumber` da coordenadas por línea, lo que permite descartar encabezados y pies de página por posición en vez de por regex frágiles. La salida es JSON, y los tests de validación (93 controles, numeración continua, títulos iguales entre 27001 y 27002) corren en Vitest sobre el JSON, así CI no necesita Python. El script registra el SHA-256 del PDF de origen en cada JSON.

## D-04 · Derechos de autor del texto normativo con repositorio público ⚠ requiere tu confirmación
`enzozilic/mc` es **público**. Versionar los PDF (`docs/normas/`) o los JSON con texto completo (`packages/catalog/data/`) los publicaría, contra la regla 6 de la especificación. Opciones:
- **A (recomendada):** hacer el repositorio privado antes de la Fase 2 y versionar todo como pide la especificación.
- **B:** mantenerlo público; los PDF y los JSON con texto completo quedan en `.gitignore` y se generan localmente con `pnpm catalog:extract`; solo se versiona `nmx-27001-anexo-a.index.json` (números y títulos). El seed falla con un mensaje claro si faltan los JSON completos.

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

## Evidencias derivadas (pendiente, Fase 2)
Aquí se listarán las evidencias con `derivada: true` para tu revisión.
