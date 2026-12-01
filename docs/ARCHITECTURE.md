# Arquitectura — Atalaya (nombre provisional, `APP_NAME`)

Plataforma SaaS multi-tenant de gestión de cumplimiento y ciberseguridad (GRC) para pymes.
Norma principal: **NMX-I-27001-NYCE-2022 (equivalente a ISO/IEC 27001:2022)** con su guía de controles NMX-I-27002-NYCE-2022.

> Estado: **Fase 1 (Base) implementada.** Las decisiones están en [`DECISIONS.md`](./DECISIONS.md); el avance por fase, en la §9.

---

## 1. Visión general

```mermaid
flowchart LR
  subgraph Cliente
    B[Navegador<br/>app + /trust/:slug]
    AG[Agente / MDM futuro]
    WH[Herramientas externas<br/>webhooks de incidentes]
  end

  subgraph "apps/web (Next.js App Router, un solo dominio)"
    UI[UI React Server Components<br/>+ shadcn/ui]
    API["Route handlers /api/v1/*<br/>Zod + RBAC + rate limit"]
    SA[Server actions finas]
  end

  subgraph packages
    CORE[core<br/>servicios de dominio puros<br/>motor de cumplimiento, máquinas de estado]
    DB[db<br/>Prisma + cliente con alcance de tenant]
    CAT[catalog<br/>datos NMX extraídos + loader]
    CON[connectors<br/>interfaz Connector + mocks + Dominios real]
    MAIL[email<br/>Resend / SMTP]
    AI[ai<br/>Anthropic + RAG]
  end

  subgraph "apps/worker (BullMQ)"
    JOBS[vencimientos · notificaciones<br/>escaneos · recálculo de cumplimiento<br/>indexación RAG]
  end

  PG[(PostgreSQL 16<br/>+ pgvector)]
  RD[(Redis)]
  S3[(MinIO / S3)]
  MP[Mailpit / SMTP]
  ANT[API de Anthropic]

  B --> UI --> CORE
  B --> API --> CORE
  AG --> API
  WH --> API
  SA --> CORE
  CORE --> DB --> PG
  CORE --> RD
  JOBS --> CORE
  JOBS --> CON
  CORE --> S3
  MAIL --> MP
  AI --> ANT
  RD --> JOBS
```

### Principios

1. **Un solo dominio, una sola app web.** UI, API, página pública del reporte (`/trust/:slug`) e ingesta de agentes viven en `apps/web`. Solo los jobs se ejecutan en un proceso aparte (`apps/worker`), que reutiliza los mismos paquetes.
2. **La lógica vive en `packages/core`, no en las rutas.** Las rutas y server actions solo validan (Zod), autorizan (RBAC) y llaman a servicios. Así el motor de cumplimiento, los porcentajes y las máquinas de estado son funciones puras testeables y **una sola fuente** para Centro de mando, Implementación y Cumplimiento.
3. **Tenant obligatorio por construcción.** Ningún código de aplicación importa el cliente Prisma "crudo": recibe un `TenantDb` ya ligado a un `organizationId` (ver §4).
4. **Catálogo normativo como datos versionados**, generados por script reproducible desde los PDF; nunca escritos a mano.
5. **Todo cambio relevante emite un evento de dominio** (`document.approved`, `check.failed`, `person.terminated`…). Los eventos alimentan: audit log, recálculo de cumplimiento, tareas automáticas, onboarding y notificaciones.

---

## 2. Stack

| Capa           | Elección                                                                                                                                            | Motivo                                                                                                                |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Monorepo       | pnpm workspaces + Turborepo                                                                                                                         | Caché de lint/typecheck/test por paquete.                                                                             |
| Runtime        | Node 22 LTS, TypeScript estricto                                                                                                                    | —                                                                                                                     |
| Web            | Next.js 16 (App Router, `proxy.ts`) + Tailwind 4 + componentes estilo shadcn sobre Radix (`packages/ui`); TanStack Table y Recharts desde la Fase 3 | Según especificación.                                                                                                 |
| API            | Route handlers de Next.js bajo `/api/v1`                                                                                                            | Un solo dominio/despliegue; NestJS añadiría un segundo servicio sin ganancia real porque la lógica ya está en `core`. |
| ORM / BD       | Prisma 7 (generador `prisma-client`, adaptador `@prisma/adapter-pg`) + PostgreSQL 16                                                                | Imagen `pgvector/pgvector:pg16`; la extensión se activa en la Fase 7.                                                 |
| Auth           | Auth.js v5 (magic link + Google), adaptador Prisma, sesiones en BD                                                                                  | Sesión en BD permite revocar y registrar último acceso.                                                               |
| Jobs           | BullMQ + Redis                                                                                                                                      | Vencimientos, notificaciones, escaneos, recálculo.                                                                    |
| Archivos       | S3 (MinIO local), URLs firmadas, detección de MIME por contenido (`file-type`)                                                                      | —                                                                                                                     |
| Email          | Interfaz `MailProvider` con Resend y SMTP; Mailpit en local                                                                                         | —                                                                                                                     |
| i18n           | `next-intl`, `es` por defecto, `en` segundo                                                                                                         | —                                                                                                                     |
| IA             | API de Anthropic; RAG con búsqueda híbrida (FTS español + pgvector)                                                                                 | Ver DECISIONS D-07.                                                                                                   |
| Tests          | Vitest (unidad/integración con Postgres real vía docker), Playwright (e2e)                                                                          | —                                                                                                                     |
| Extracción NMX | Python 3 + `pdfplumber` (`scripts/extract-normas.py`), salida JSON validada por Vitest                                                              | pdfplumber da coordenadas para limpiar encabezados/pies; ver D-03.                                                    |

---

## 3. Estructura del monorepo

```
.
├── apps/
│   ├── web/                    # Next.js: UI, /api/v1, /trust/:slug, /help
│   │   ├── app/(auth)/         # login, verificación
│   │   ├── app/(app)/          # layout con menú lateral; un directorio por módulo
│   │   ├── app/trust/[slug]/   # reporte público (sin sesión)
│   │   ├── app/api/v1/         # route handlers
│   │   └── content/help/       # artículos de ayuda en Markdown (es/en)
│   └── worker/                 # procesos BullMQ
├── packages/
│   ├── core/                   # servicios de dominio, eventos, RBAC, motor de cumplimiento
│   ├── db/                     # schema.prisma, migraciones, cliente con tenant, seed
│   ├── catalog/                # data/*.json extraídos + loader + tests de validación
│   ├── connectors/             # interfaz Connector, chequeos, mocks, Dominios real
│   ├── email/                  # MailProvider + plantillas
│   ├── ai/                     # cliente Anthropic, chunking, retrieval
│   └── ui/                     # componentes compartidos (Radix + Tailwind), tokens de marca
├── scripts/extract-normas.py   # Fase 2
├── eslint.config.mjs · tsconfig.base.json · turbo.json · playwright.config.ts
├── docs/ (ARCHITECTURE, DECISIONS, normas/)
├── e2e/                        # Playwright
├── docker-compose.yml
└── .env.example
```

---

## 4. Multi-tenancy y seguridad

**Modelo:** base de datos compartida, columna `organizationId` en toda tabla de tenant.

**Tres capas de defensa (implementadas en la Fase 1):**

1. **Cliente con alcance** — `forTenant({ organizationId, userId }).run(tx => …)` (`packages/db/src/tenant.ts`). Abre una transacción, fija `app.org_id`/`app.user_id` con `set_config(…, true)` y ejecuta `SET LOCAL ROLE atalaya_app`. Una extensión de Prisma añade `organizationId` a todo `where` de los modelos tenant y valida que los `create` apunten a la organización del contexto (lanza `TenantViolationError` si no). El cliente sin alcance solo se exporta desde `@atalaya/db/unsafe`, y ESLint (`no-restricted-imports`) lo prohíbe fuera de una lista explícita de archivos de plataforma (`eslint.config.mjs`).
2. **Row-Level Security en PostgreSQL** — la migración `*_rls` (generada por `pnpm --filter @atalaya/db rls:sql` desde `TENANT_MODELS`) crea el rol `atalaya_app` (NOLOGIN, sin BYPASSRLS) y una política `tenant_isolation` por tabla: `"organizationId" = current_setting('app.org_id')`. Casos especiales: `Membership` también es visible para su propio usuario (selector de organización), `Organization` es visible si es la activa o el usuario es miembro, y `Training`/`QuizQuestion` admiten `organizationId` nulo (catálogo global, solo lectura). El rol no tiene UPDATE/DELETE en `AuditLog` (append-only), no puede escribir el catálogo global y no puede leer las tablas de Auth.js.
3. **Tests** — `tenant-models.test.ts` compara `TENANT_MODELS` con los modelos de `schema.prisma` que tienen `organizationId`; `rls.test.ts` verifica en la BD que **toda** tabla tenant tiene RLS y su política; `tenant-isolation.test.ts` comprueba lecturas, escrituras, SQL crudo, audit log y catálogo global entre dos organizaciones; el e2e de la Fase 1 lo comprueba vía HTTP. Añadir un modelo con `organizationId` sin su política hace fallar CI.

Todas las tablas de tenant, **incluidas las de unión** (`RiskAsset`, `TrustItem`, `DocumentRequirement`…), llevan `organizationId` para que RLS las cubra directamente.

**Contexto de petición:** `getRequestContext()` resuelve sesión → membresía activa en la organización seleccionada (cookie `org`) → `{ user, org, role, db: forTenant(org.id) }`. Toda ruta parte de ahí.

**RBAC:** matriz declarativa `permissions.ts` (`recurso:acción` → roles). Middleware `requirePermission('documents:approve')`. La UI usa la misma matriz para deshabilitar botones _con tooltip que explica el motivo_.

| Rol                         | Resumen                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------- |
| `owner`                     | Todo, incluido plan, eliminar organización, transferir propiedad.                      |
| `admin`                     | Todo salvo plan y propiedad.                                                           |
| `editor`                    | Crear/editar entidades del SGSI; no gestiona miembros ni integraciones.                |
| `viewer`                    | Lectura de todo el tenant.                                                             |
| `sales`                     | Solo Reporte: ver, previsualizar, crear y revocar links.                               |
| `consultant`                | Lectura + comentar y aprobar/rechazar el paso "Revisión del consultor" de actividades. |
| `auditor` _(añadido, D-05)_ | Solo `/audit`, solo lectura, con `expiresAt` obligatorio.                              |

Además, `User.isPlatformAdmin` para administración de la plataforma (planes, límites de dominios). No es un rol de tenant.

**Otros controles:** Zod en toda entrada; rate limit por IP/usuario con Redis (sliding window) en auth, API pública, ingesta y trust; cabeceras propias (HSTS, CSP con nonce, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`) configuradas en `next.config` / middleware, para que la plataforma pase sus propios chequeos de Dominios; credenciales de integraciones cifradas con AES-256-GCM (`ENCRYPTION_KEY`); tokens de links compartidos, capacitaciones e ingesta guardados como hash SHA-256.

---

## 5. Eventos, jobs y recálculo

```mermaid
sequenceDiagram
  participant S as Servicio core
  participant DB as Postgres
  participant Q as BullMQ
  participant W as Worker
  S->>DB: transacción: cambio + AuditLog + DomainEvent (outbox)
  W->>DB: relay del outbox
  W->>Q: encola handlers
  Q->>W: compliance.recompute(org, requisitos afectados)
  Q->>W: tasks.syncAutomated / onboarding.mark / notify
```

- **Outbox transaccional** (`DomainEvent`): el evento se escribe en la misma transacción que el cambio, así nunca se pierde un recálculo.
- **Recálculo incremental**: cada evento sabe qué `EvidenceRequirement` toca; se recalculan solo los controles afectados y se actualiza `ControlStatus`. Recálculo completo nocturno como red de seguridad.
- **Jobs programados**: vencimientos de documentos (diario), recordatorios de tareas vencidas, capacitaciones, campañas de revisión de accesos (trimestral), escaneos de dominios, sincronización de conectores.

---

## 6. Motor de cumplimiento (resumen; se implementa en Fase 2)

Función pura en `core/compliance`:

```
evaluateControl(control, evidences[], facts) -> { status, met, total, missing[] }
```

- Un **control cumple** si _todas_ sus evidencias requeridas están vigentes. **Parcial** si alguna, **No cumple** si ninguna. Controles marcados "no aplicable" en la Declaración de Aplicabilidad salen del denominador.
- Una **evidencia está vigente** según su `sourceType`: documento aprobado y no vencido; matriz completa (p. ej. todos los activos con clasificación y dueño); chequeo de monitoreo en `pass`; capacitación completada por el % requerido del personal en alcance; tarea cerrada; registro manual aprobado.
- **% de norma** = controles cumplidos / controles aplicables. **% de cláusula/tema** con la misma función.
- **Normas mapeadas** (PCI, SOC 2…): el estado de cada requisito se deriva de los controles NMX mapeados; para normas no contratadas se muestra `% parcial (por controles compartidos)`.
- **Actividades** tienen su propio % (pasos completados) calculado por una única función `activityProgress()`, usada por fase, por norma y en el Centro de mando (evita el caso "Fase 9: 3/4" junto a "58/58").

---

## 7. Modelo de datos completo

Convenciones: todas las tablas tienen `id` (cuid), `createdAt` y casi todas `updatedAt`. El esquema completo está en `packages/db/prisma/schema.prisma` y ya está migrado (incluye las tablas de fases futuras). Añadidos respecto a los diagramas: `Invitation.membershipExpiresAt` (vencimiento del auditor), `OrgSequence` (IDs `A49-2026`), `organizationId` en tablas de unión y `DocumentChunk` sin columna de embeddings hasta la Fase 7. Las marcadas **T** llevan `organizationId` (tenant). Fechas en UTC; se presentan en la zona horaria de la organización con formato `dd-mm-aaaa`. Los diagramas se dividen por dominio para que sean legibles; las relaciones entre dominios se repiten donde hacen falta.

### 7.1 Identidad, organizaciones y plataforma

```mermaid
erDiagram
  User ||--o{ Account : "OAuth"
  User ||--o{ Session : ""
  User ||--o{ Membership : ""
  Organization ||--o{ Membership : ""
  Organization ||--o{ Invitation : ""
  Organization ||--|| OrganizationSettings : ""
  Organization ||--o{ SecurityCommitteeMember : ""
  Organization }o--|| Plan : ""
  Organization ||--o{ OrgFramework : "normas contratadas"
  Organization ||--o{ AuditLog : ""
  Organization ||--o{ DomainEvent : "outbox"
  Organization ||--o{ Notification : ""
  User ||--o{ Notification : ""
  User ||--o{ UserPreference : ""
  Organization ||--o{ Lead : "Contáctanos"

  User {
    string id PK
    string email UK
    string name
    string image
    datetime emailVerified
    boolean isPlatformAdmin
    string locale "es|en"
  }
  Account { string userId FK  string provider  string providerAccountId }
  Session { string sessionToken UK  string userId FK  datetime expires }
  VerificationToken { string identifier  string token UK  datetime expires }
  Organization {
    string id PK
    string name
    string slug UK
    string logoFileId FK
    string timezone "America/Santiago"
    string planId FK
    datetime deletedAt
  }
  OrganizationSettings {
    string organizationId PK,FK
    json assetTypes
    json criticalityScale
    json classificationScale
    json riskMatrixConfig "5x5, umbrales"
    json taskAutoAssignRules
    int maxDomains "override del plan"
  }
  Membership {
    string id PK
    string organizationId FK "T"
    string userId FK
    enum role "owner|admin|editor|viewer|sales|consultant|auditor"
    enum status "active|disabled"
    datetime expiresAt "obligatorio para auditor"
    datetime lastSeenAt
  }
  Invitation {
    string organizationId FK "T"
    string email
    enum role
    string tokenHash UK
    datetime expiresAt
    datetime acceptedAt
    string invitedById FK
  }
  SecurityCommitteeMember { string organizationId FK "T"  string personId FK  string roleInCommittee }
  Plan { string id PK  string name  int maxDomains  int maxIntegrations  json features }
  OrgFramework {
    string organizationId FK "T"
    string frameworkVersionId FK
    enum status "active|certified|locked"
    datetime certifiedAt
    string migratedFromId FK
  }
  Lead { string organizationId FK "T"  string frameworkId FK  string message  string contactEmail }
  AuditLog {
    string id PK
    string organizationId FK "T, nulo = plataforma"
    string actorUserId FK
    enum actorType "user|system|connector|public"
    string action "document.approved"
    string entityType
    string entityId
    json before
    json after
    string ip
    string userAgent
    datetime at
  }
  DomainEvent {
    string organizationId FK "T"
    string type
    json payload
    datetime processedAt
    int attempts
  }
  Notification {
    string organizationId FK "T"
    string userId FK
    string type
    json payload
    string link
    datetime readAt
    datetime emailedAt
  }
  UserPreference { string userId FK  string organizationId FK "T"  string key  json value }
```

`AuditLog` es append-only (sin UPDATE/DELETE para el rol de la app, vía permisos de Postgres).

### 7.2 Catálogo normativo (global, versionado)

```mermaid
erDiagram
  Framework ||--o{ FrameworkVersion : ""
  FrameworkVersion ||--o{ Requirement : ""
  Requirement ||--o{ Requirement : "padre (tema/cláusula → control)"
  Requirement ||--o{ RequirementAttribute : "atributos 27002"
  Requirement ||--o{ EvidenceRequirement : ""
  Requirement ||--o{ RequirementMapping : "origen"
  Requirement ||--o{ RequirementMapping : "destino"
  FrameworkVersion ||--o{ ActivityPhase : ""
  ActivityPhase ||--o{ ActivityTemplate : ""
  ActivityTemplate ||--o{ ActivityTemplateRequirement : ""
  Requirement ||--o{ ActivityTemplateRequirement : ""
  EvidenceRequirement }o--o| ActivityTemplate : "producida por"

  Framework {
    string id PK
    string key UK "nmx-27001|iso-27701|iso-42001|pci-dss|soc2"
    string name
    string displayName "NMX-I-27001-NYCE-2022 (equivalente a ISO/IEC 27001:2022)"
    boolean isPrimary
  }
  FrameworkVersion {
    string id PK
    string frameworkId FK
    string version "PROY-2022 | 2022"
    string variant "SAQ A, SAQ D-SP... (PCI)"
    enum status "draft|published|superseded"
    string sourceDocument "PROY-NMX-I-27001-NYCE-2022.pdf"
    string sourceSha256
    boolean isSampleData "true para normas sin documento"
  }
  Requirement {
    string id PK
    string frameworkVersionId FK
    string parentId FK
    enum kind "section|clause|theme|control"
    string code "4.3 | 5.1 | 8.34"
    string title
    text text "requisito / texto del control (protegido)"
    text purpose "27002"
    text guidance "27002 guía de implementación"
    text otherInfo "27002"
    int sortOrder
    boolean publicTitleOnly "siempre true en NMX"
  }
  RequirementAttribute {
    string requirementId FK
    enum dimension "controlType|securityProperty|cyberConcept|operationalCapability|securityDomain"
    string value "#Preventivo, #Confidencialidad..."
  }
  EvidenceRequirement {
    string id PK
    string requirementId FK
    string code "8.24-E1"
    string title
    enum sourceType "document|matrix|check|training|task|manual"
    string sourceKey "matrix:assets.complete | check:domain.hsts"
    string activityTemplateId FK
    string fuente "NMX-I-27002 §8.24, guía de implementación"
    boolean derivada
    int reviewPeriodMonths
  }
  RequirementMapping {
    string fromRequirementId FK
    string toRequirementId FK
    enum kind "equivalent|partial|successor"
    string note
  }
  ActivityPhase { string frameworkVersionId FK  int number  string name }
  ActivityTemplate {
    string id PK
    string phaseId FK
    string key UK "alcance-sgsi"
    string title
    text description
    string templateFileKey "plantilla .docx en S3"
    int sortOrder
  }
  ActivityTemplateRequirement { string activityTemplateId FK  string requirementId FK }
```

- **Hub de mapeo:** las normas secundarias se mapean contra controles NMX (`RequirementMapping.kind = equivalent|partial`).
- **Migración entre versiones:** al publicar la NMX definitiva se carga un nuevo `FrameworkVersion`; `RequirementMapping.kind = successor` enlaza cada control con su sucesor y un servicio migra `OrgActivity`, `EvidenceLink` y `ControlApplicability` de la organización, dejando informe de lo no migrable.
- **Derechos de autor:** `text`, `purpose`, `guidance` y `otherInfo` nunca salen por la API pública ni por `/trust`; el serializador público solo expone `code` y `title`.

### 7.3 Implementación, documentos y cumplimiento

```mermaid
erDiagram
  Organization ||--o{ OrgActivity : ""
  ActivityTemplate ||--o{ OrgActivity : ""
  OrgActivity ||--o{ ActivityTransition : "historial de la máquina de estados"
  OrgActivity ||--o{ ActivityLink : "documentos editables"
  OrgActivity ||--o| Document : "documento final"
  Document ||--o{ DocumentVersion : ""
  DocumentVersion }o--|| File : ""
  Document ||--o{ DocumentReview : "mantener documentación"
  Document ||--o{ DocumentRequirement : "controles asociados"
  Requirement ||--o{ DocumentRequirement : ""
  Organization ||--o{ ControlApplicability : "Declaración de Aplicabilidad"
  Requirement ||--o{ ControlApplicability : ""
  Organization ||--o{ EvidenceLink : ""
  EvidenceRequirement ||--o{ EvidenceLink : ""
  Organization ||--o{ ControlStatus : "materializado"
  Requirement ||--o{ ControlStatus : ""
  Organization ||--o{ Comment : ""
  Organization ||--o{ File : ""

  OrgActivity {
    string id PK
    string organizationId FK "T"
    string activityTemplateId FK
    enum state "not_started|drafting|in_consultant_review|changes_requested|in_approval|awaiting_final_upload|communicating|done"
    string ownerMembershipId FK
    boolean disabled
    string disabledReason
    datetime startedAt
    datetime completedAt
  }
  ActivityTransition {
    string organizationId FK "T"
    string orgActivityId FK
    string fromState
    string toState
    string actorUserId FK
    string note
    datetime at
  }
  ActivityLink { string organizationId FK "T"  string orgActivityId FK  string title  string url }
  Document {
    string id PK
    string organizationId FK "T"
    enum kind "policy|evidence|custom"
    string name
    text description "2000 car., la usa la IA"
    string orgActivityId FK
    string ownerMembershipId FK
    string currentVersionId FK
    enum status "draft|approved|expiring|expired"
    datetime approvedAt
    int reviewPeriodMonths "12 por defecto"
    datetime expiresAt
    enum publicVisibility "private|public|on_request|nda"
  }
  DocumentVersion {
    string organizationId FK "T"
    string documentId FK
    string versionLabel "1.2"
    string fileId FK
    string uploadedById FK
    datetime approvedAt
    string approvedById FK
  }
  DocumentReview { string organizationId FK "T"  string documentId FK  string reviewedById FK  string note  datetime newExpiresAt }
  DocumentRequirement { string documentId FK  string requirementId FK  string evidenceRequirementId FK }
  File {
    string id PK
    string organizationId FK "T"
    string storageKey
    string fileName
    string mimeType "detectado por contenido"
    int sizeBytes
    string sha256
    string uploadedById FK
  }
  ControlApplicability {
    string organizationId FK "T"
    string requirementId FK
    boolean applicable
    text justification
    enum implementationStatus "planned|implemented"
  }
  EvidenceLink {
    string organizationId FK "T"
    string evidenceRequirementId FK
    enum sourceType "document|matrix|check|training|task|manual"
    string sourceId
    enum status "valid|expiring|invalid|missing"
    datetime validUntil
    datetime evaluatedAt
  }
  ControlStatus {
    string organizationId FK "T"
    string requirementId FK
    enum status "compliant|partial|non_compliant|not_applicable"
    int evidencesMet
    int evidencesTotal
    datetime computedAt
  }
  Comment {
    string organizationId FK "T"
    string entityType "activity|document|task|incident..."
    string entityId
    string authorUserId FK
    text body
    string parentId FK
  }
```

### 7.4 Personal, activos, riesgos y accesos

```mermaid
erDiagram
  Organization ||--o{ Department : "áreas"
  Department ||--o{ Person : ""
  Person ||--o| Asset : "recurso humano"
  Person ||--o{ Asset : "dueño"
  Person ||--o{ AccessGrant : ""
  Asset ||--o{ AccessGrant : "sistema"
  Asset ||--o{ RiskAsset : ""
  Risk ||--o{ RiskAsset : ""
  Risk ||--o{ RiskTreatmentControl : ""
  Requirement ||--o{ RiskTreatmentControl : ""
  RiskCatalogItem }o--o{ Risk : "sugerido"
  Organization ||--o{ MatrixSnapshot : "versiones"
  Organization ||--o{ AccessReviewCampaign : ""
  AccessReviewCampaign ||--o{ AccessReviewItem : ""
  AccessGrant ||--o{ AccessReviewItem : ""
  Organization ||--o{ ImportJob : ""

  Person {
    string id PK
    string organizationId FK "T"
    string firstName
    string lastName
    string email "mail de la empresa"
    string departmentId FK
    string position
    date hireDate
    date terminationDate
    enum status "active|inactive"
    string[] frameworkScope "alcance normativo"
    string externalSource "google|m365|csv|manual"
    string externalId
  }
  Department { string organizationId FK "T"  string name }
  Asset {
    string id PK
    string organizationId FK "T"
    string code "A49-2026 (secuencia por org y año)"
    string name
    string description "240"
    enum type "hardware|physical_location|human_resource|service|software|application|other"
    enum classification "public|internal|restricted|confidential"
    enum criticality "very_high|high|medium|low"
    string ownerPersonId FK
    string personId FK "si es recurso humano"
    boolean inAccessMatrix
    json customFields
    datetime deletedAt
  }
  Risk {
    string id PK
    string organizationId FK "T"
    string code "R12-2026"
    string name
    string[] assetTypes
    string ownerPersonId FK
    int inherentImpact "1-5"
    int inherentProbability "1-5"
    enum treatment "mitigate|accept|transfer|avoid"
    text treatmentPlan
    date treatmentDueDate
    string treatmentResponsibleId FK
    int residualImpact
    int residualProbability
  }
  RiskAsset { string riskId FK  string assetId FK }
  RiskTreatmentControl { string riskId FK  string requirementId FK "A.8.24" }
  RiskCatalogItem { string id PK  string assetType  string name  string description "global" }
  MatrixSnapshot {
    string organizationId FK "T"
    enum matrix "assets|risks|access"
    int version
    json data
    string createdById FK
    string note
  }
  AccessGrant {
    string id PK
    string organizationId FK "T"
    string personId FK
    string systemAssetId FK
    string role "Usuario estándar"
    date grantedAt
    date revokedAt
    string evidenceFileId FK
    string evidenceUrl
    string revocationEvidenceFileId FK
  }
  AccessReviewCampaign {
    string organizationId FK "T"
    string name "T1-2027"
    date startsAt
    date dueAt
    enum status "open|closed"
    string reportFileId FK
  }
  AccessReviewItem {
    string organizationId FK "T"
    string campaignId FK
    string accessGrantId FK
    string reviewerPersonId FK "dueño del sistema"
    enum decision "pending|confirm|revoke"
    datetime decidedAt
  }
  ImportJob {
    string organizationId FK "T"
    enum kind "people|assets|access|faq"
    string fileId FK
    enum status "validating|ready|applied|failed"
    json errors
    int rowCount
  }
```

Estado de acceso por persona (derivado, no almacenado): _Activo_ · _Baja incompleta_ (persona con `terminationDate` y algún `AccessGrant` sin `revokedAt`) · _Baja completada_.

### 7.5 Tareas, onboarding, monitoreo y dispositivos

```mermaid
erDiagram
  Organization ||--o{ Task : ""
  Membership ||--o{ Task : "responsable"
  Organization ||--o{ TaskAssignmentRule : ""
  Organization ||--o{ OnboardingStep : ""
  Organization ||--o{ Integration : ""
  Integration ||--o{ CheckResult : ""
  CheckDefinition ||--o{ CheckResult : ""
  CheckDefinition ||--o{ CheckRequirement : ""
  Requirement ||--o{ CheckRequirement : ""
  Organization ||--o{ MonitoredDomain : ""
  MonitoredDomain ||--o{ CheckResult : ""
  Organization ||--o{ Device : ""
  Person ||--o{ Device : ""
  Organization ||--o{ IngestToken : ""
  CheckResult ||--o| Task : "tarea automática"

  Task {
    string id PK
    string organizationId FK "T"
    string title
    string description "240"
    enum category "staff|members|documents|access|assets|risks|app_security|domains|devices|cloud|pentest|incidents|other"
    enum priority "very_high|high|medium|low|very_low"
    enum status "pending|completed"
    date dueDate
    string assigneeMembershipId FK
    boolean automated
    string sourceType "check_result|document|access_grant|pentest_finding"
    string sourceId
    datetime completedAt
  }
  TaskAssignmentRule { string organizationId FK "T"  enum category  string assigneeMembershipId FK  enum defaultPriority  int defaultDueDays }
  OnboardingStep { string organizationId FK "T"  string stepKey  datetime completedAt  enum completedBy "auto|manual" }
  Integration {
    string id PK
    string organizationId FK "T"
    enum provider "google_workspace|m365|slack|github|jira|aws|azure|gcp|mdm"
    enum status "connected|error|disconnected"
    bytes encryptedCredentials
    json config
    datetime lastSyncAt
    string lastError
  }
  CheckDefinition {
    string key PK "domain.hsts | github.branch_protection"
    enum provider
    string title
    enum severity "critical|high|medium|low|info"
    text remediation
  }
  CheckRequirement { string checkKey FK  string requirementId FK }
  CheckResult {
    string id PK
    string organizationId FK "T"
    string checkKey FK
    string integrationId FK
    string domainId FK
    string targetRef "repo, usuario, bucket..."
    enum status "pass|fail|error"
    json details
    datetime firstFailedAt
    datetime lastRunAt
    datetime resolvedAt
  }
  MonitoredDomain { string organizationId FK "T"  string hostname  datetime lastScanAt  json lastSummary }
  Device {
    string organizationId FK "T"
    string personId FK
    string hostname
    string os
    string serial
    boolean diskEncrypted
    boolean antivirus
    boolean upToDate
    boolean screenLock
    datetime lastSeenAt
    string source "agent|mdm|manual"
  }
  IngestToken { string organizationId FK "T"  enum kind "devices|incidents"  string tokenHash  datetime revokedAt }
```

Regla clave: una `Task` con `automated = true` **no se puede completar a mano**; se completa cuando su `CheckResult` (u origen) pasa a `pass`/resuelto, y se reabre si vuelve a fallar.

### 7.6 Reporte público, auditoría, pentesting, capacitaciones, incidentes e IA

```mermaid
erDiagram
  Organization ||--o| TrustReport : ""
  TrustReport ||--o{ TrustReportFramework : ""
  TrustReport ||--o{ TrustReportDocument : ""
  TrustReport ||--o{ TrustCategory : ""
  TrustCategory ||--o{ TrustItem : ""
  TrustReport ||--o{ TrustFaq : ""
  TrustReport ||--o{ TrustCustomReport : ""
  TrustReport ||--o{ ShareLink : ""
  ShareLink ||--o{ ShareLinkVisit : ""
  Organization ||--o{ AuditExport : ""
  Organization ||--o{ PentestProject : ""
  PentestProject ||--o{ PentestFinding : ""
  PentestFinding }o--o| Asset : ""
  Organization ||--o{ ScanSchedule : ""
  Training ||--o{ QuizQuestion : ""
  Training ||--o{ TrainingCampaign : ""
  TrainingCampaign ||--o{ TrainingAssignment : ""
  Person ||--o{ TrainingAssignment : ""
  Organization ||--o{ Incident : ""
  Incident ||--o{ IncidentEvent : "línea de tiempo"
  Incident }o--o{ Asset : "afectados"
  Organization ||--o{ AiConversation : ""
  AiConversation ||--o{ AiMessage : ""
  DocumentVersion ||--o{ DocumentChunk : ""

  TrustReport {
    string organizationId FK "T"
    string slug UK
    json companyProfile
    enum status "draft|published"
    datetime publishedAt
  }
  TrustReportFramework { string trustReportId FK  string orgFrameworkId FK }
  TrustReportDocument { string trustReportId FK  string documentId FK  enum visibility "public|on_request|nda" }
  TrustCategory { string trustReportId FK  string name  int sortOrder }
  TrustItem { string categoryId FK  string title  text body }
  TrustFaq { string trustReportId FK  string question  text answer }
  TrustCustomReport { string trustReportId FK  string title  string fileId FK  enum visibility }
  ShareLink {
    string organizationId FK "T"
    string trustReportId FK
    string name
    string tokenHash UK
    string[] recipients
    datetime expiresAt "nulo = sin vencimiento"
    datetime revokedAt
    int viewCount
  }
  ShareLinkVisit { string shareLinkId FK  datetime at  string ipHash  string userAgent }
  AuditExport { string organizationId FK "T"  string requestedById FK  enum status  string fileId FK }
  PentestProject {
    string organizationId FK "T"
    string name
    text scope
    string provider
    date startDate
    date endDate
    enum status "planned|in_progress|reported|closed"
    string reportFileId FK
  }
  PentestFinding {
    string organizationId FK "T"
    string projectId FK
    string title
    decimal cvssScore
    string cvssVector
    enum severity
    string assetId FK
    text description
    text recommendation
    enum remediationStatus "open|in_remediation|fixed|retest_passed|retest_failed|accepted"
  }
  ScanSchedule { string organizationId FK "T"  string domainId FK  string cron  datetime nextRunAt }
  Training {
    string id PK
    string organizationId FK "nulo = catálogo global"
    string title
    enum contentType "video|text"
    text content
    string videoUrl
    int passingScore
  }
  QuizQuestion { string trainingId FK  text question  json options  int correctIndex }
  TrainingCampaign { string organizationId FK "T"  string trainingId FK  string name  date dueAt  string recurrence "anual" }
  TrainingAssignment {
    string organizationId FK "T"
    string campaignId FK
    string personId FK
    string tokenHash UK
    enum status "pending|sent|started|passed|failed"
    int score
    datetime completedAt
    string certificateFileId FK
    int remindersSent
  }
  Incident {
    string organizationId FK "T"
    string code
    string title
    datetime detectedAt
    enum severity
    string category
    enum status "detected|analyzing|contained|eradicated|closed"
    string ownerMembershipId FK
    text lessonsLearned
    string source "manual|webhook|email"
  }
  IncidentEvent { string organizationId FK "T"  string incidentId FK  string actorUserId FK  string action  text note  datetime at }
  AiConversation { string organizationId FK "T"  string userId FK  string title }
  AiMessage { string organizationId FK "T"  string conversationId FK  enum role  text content  json citations  int inputTokens  int outputTokens }
  DocumentChunk {
    string organizationId FK "T"
    string documentVersionId FK
    int chunkIndex
    text content
    tsvector tsv "FTS español"
    vector embedding "pgvector, opcional"
  }
```

---

## 8. Navegación y rutas

| Grupo           | Módulo                                                       | Ruta                                                                                  |
| --------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| —               | Primeros pasos                                               | `/onboarding`                                                                         |
| —               | Centro de mando                                              | `/command-center`                                                                     |
| Gestión         | Implementación · Personal · Reporte · Tareas · Cumplimiento  | `/implementation`, `/staff`, `/trust-report`, `/tasks`, `/compliance`                 |
| Evidencias      | Documentos · Activos · Riesgos · Accesos · Auditoría         | `/documents`, `/assets`, `/risks`, `/access`, `/audit`                                |
| Monitoreo       | Seguridad de Apps · Dominios · Dispositivos · Cloud Security | `/monitoring/apps`, `/monitoring/domains`, `/monitoring/devices`, `/monitoring/cloud` |
| Ethical Hacking | Pentesting                                                   | `/pentesting`                                                                         |
| Entrenamiento   | Capacitaciones                                               | `/trainings`                                                                          |
| SOC             | Incidentes                                                   | `/incidents`                                                                          |
| —               | Configuración                                                | `/settings/{members,integrations,company,access,assets,plan}`                         |
| Público         | Reporte de cumplimiento · capacitación sin cuenta            | `/trust/:slug`, `/t/:token`                                                           |
| Ayuda           | Centro de ayuda                                              | `/help/:slug`                                                                         |

API: `/api/v1/<recurso>` (sesión), `/api/v1/ingest/devices` y `/api/v1/ingest/incidents` (token de ingesta), `/api/auth/*` (Auth.js).

---

## 9. Estado por fase

| Fase                                | Estado    | Contenido                                                                                                                                                                                                                                           |
| ----------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Base                             | ✅        | Monorepo, docker-compose, Auth.js (enlace mágico + Google opcional), organizaciones, miembros, invitaciones y roles, RBAC, layout completo, audit log + outbox, worker BullMQ, esquema completo con RLS, seed de normas (metadatos) y Demo SpA, CI. |
| 2. Catálogo normativo + núcleo SGSI | En curso  | Extracción NMX, Implementación (7 pasos), Documentos y motor de Cumplimiento. Ver `docs/PLAN-FASE-2.md`.                                                                                                                                            |
| 3. Registros del SGSI               | ✅        | Personal (CSV), Activos, Riesgos, Accesos y campañas de revisión, versiones de matrices y evidencias de matriz. Ver `docs/PLAN-FASE-3.md`.                                                                                                          |
| 4. Operación del SGSI               | ✅        | Tareas manuales y automáticas, Primeros pasos, Centro de mando, Empresa (perfil, logo, comité) y Plan. Ver `docs/PLAN-FASE-4.md`.                                                                                                                   |
| 5. Monitoreo                        | ✅        | Dominios (DNS/TLS/HTTP), dispositivos por API de ingesta, integraciones (GitHub; el resto pendiente, D-26), chequeos como evidencia y tareas. Ver `docs/PLAN-FASE-5.md`.                                                                            |
| 6. Reporte y Auditoría              | ✅        | Editor del reporte, página pública `/trust/:slug`, enlaces compartidos con vencimiento y visitas, vista de auditoría y paquete ZIP. Ver `docs/PLAN-FASE-6.md`.                                                                                      |
| 7. Operación de seguridad           | ✅        | Capacitaciones con enlace único, cuestionario y certificado; incidentes con línea de tiempo e ingesta; pentesting con CVSS y remediación. Ver `docs/PLAN-FASE-7.md`.                                                                                |
| 8                                   | Pendiente | Pulido: notificaciones, accesibilidad, rendimiento, endurecimiento.                                                                                                                                                                                 |

### Flujo de una petición (Fase 1)

```mermaid
sequenceDiagram
  participant B as Navegador
  participant P as proxy.ts
  participant R as Route handler / página
  participant C as core (servicio)
  participant DB as Postgres (RLS)
  B->>P: GET /settings/members (cookie de sesión)
  P->>P: CSP con nonce + cabeceras de seguridad
  P->>R: petición
  R->>R: getPageContext(): sesión → membresía vigente → forTenant(org)
  R->>C: listMembers(ctx)
  C->>C: requirePermission(ctx, 'members:read')
  C->>DB: BEGIN; set_config(app.org_id); SET LOCAL ROLE atalaya_app; SELECT … WHERE organizationId = …
  DB-->>C: solo filas de la organización
```
