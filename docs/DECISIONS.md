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

## D-19 · El seed carga el catálogo desde el índice si faltan los `*.full.json`

D-04 decía que el seed fallaría sin los JSON completos, pero CI no tiene los PDF y ejecuta `pnpm db:setup`. Resolución: el seed carga siempre códigos y títulos desde `nmx-index.json` (versionado) y añade texto, propósito, guía y atributos solo si existen los `*.full.json`; si faltan, avisa cómo generarlos y sigue. El cumplimiento no depende del texto, así que la app funciona igual.

## D-20 · Códigos del Anexo A con prefijo `A.`

Las cláusulas y los controles comparten números (5.1 Liderazgo vs. 5.1 Políticas…) y `Requirement` es único por `(frameworkVersionId, code)`. Los controles se guardan como `A.5.1` y los temas como `A.5`, como en la propia ISO/IEC 27001. En el plan de implementación (`packages/catalog/src/implementation.ts`) las cláusulas van sin prefijo y los controles con `A.`.

## D-21 · Consultas en secuencia dentro de una transacción

Dentro de `ctx.db.run` las consultas se encadenan con `inSequence` en vez de `Promise.all`: el cliente pg ejecuta una consulta a la vez por conexión y avisa de que pg@9 dejará de encolarlas. Los servicios de la Fase 1 (miembros, audit log) también se migraron en la Fase 8.

## D-22 · Recálculo de cumplimiento en cola propia con debounce

Recalcular toda la organización por cada evento hacía que una ráfaga (importar personal, avanzar una actividad) encolara decenas de recálculos delante de los correos. Los eventos de cumplimiento ahora programan un job en la cola `compliance` con deduplicación de BullMQ (`RECOMPUTE_DEBOUNCE_MS`, 1,5 s por defecto): una ráfaga produce un solo recálculo y los correos no esperan.

## D-23 · Importación y exportación en CSV; XLSX pendiente

La ayuda menciona XLSX. Por ahora se importa personal y se exportan matrices en CSV (UTF-8 con BOM, abre bien en Excel, con protección contra inyección de fórmulas). XLSX necesita una librería de hojas de cálculo; queda para la Fase 8 si hace falta.

## D-24 · Tareas automáticas derivadas del estado, no de eventos sueltos

Las tareas automáticas se calculan a partir del estado actual de los módulos de origen (documentos por vencer o vencidos, activos y riesgos incompletos, tratamientos vencidos, bajas incompletas, accesos sin evidencia, revisiones de accesos pendientes o vencidas). `syncAutomatedTasks` crea las que faltan, cierra solas las que ya no aplican y reabre las que vuelven; es idempotente y corre en el mismo job con debounce que el recálculo de cumplimiento, y en el job diario. No se pueden cerrar, borrar ni cambiar de título a mano; sí se puede reasignar, priorizar y fijar fecha. Las reglas de asignación por categoría (responsable, prioridad, plazo) aplican a manuales y automáticas.

## D-25 · Correcciones transversales encontradas en la Fase 4

- **Fechas vacías:** `z.coerce.date()` convierte `null` en 1970-01-01. Los formularios envían `null` en una fecha vacía, así que la fecha de ingreso, de alta de un acceso o de tratamiento podía guardarse como 1970. Todas las fechas de entrada usan ahora `optionalDateInput` / `requiredDateInput` (`packages/core/src/lib/input.ts`). La base local no tenía datos reales afectados.
- **`.default()` y `null`:** igual que arriba, un select vacío llega como `null` y `.default()` no lo cubre; los campos con valor por defecto aceptan `null`.
- **Límite por ruta:** `withContext({ limit })` compartía el bucket general del usuario, así que tras 5 llamadas cualesquiera una ruta con `limit: 5` respondía 429. Ahora el límite general (60/min) aplica a toda la API y `limit` usa un bucket propio por ruta con ids normalizados.
- **`REDIS_URL` con índice:** el worker ignoraba `/N` (y usuario/TLS) al conectar BullMQ. Ahora respeta índice, credenciales y `rediss://`.

## D-26 · Conectores: GitHub real; el resto «Próximamente» (reemplazada por D-39)

Google Workspace, Microsoft 365, Slack, Jira, AWS, Azure y GCP necesitan OAuth o SDK y, sobre todo, una app registrada en cada proveedor (client id/secret, URLs de retorno, revisión de permisos) que debe crear el propietario del producto. Para no fingir chequeos, esos conectores se muestran como «Próximamente» y no se pueden conectar. GitHub y Bitdefender GravityZone (D-31) funcionan de verdad; GitHub con un token de solo lectura: 2FA obligatorio en la organización, como máximo 3 owners y protección de la rama por defecto en los 30 repositorios con push más reciente. El catálogo (`packages/catalog/src/checks.ts`) y la interfaz de conectores ya admiten agregar los demás. Dime por cuál seguir y con qué cuentas de prueba.

## D-27 · Escaneo de dominios y SSRF

El servidor se conecta a dominios que escribe el cliente. Solo se aceptan nombres públicos (sin IP, puerto ni TLD internos); se resuelven y se rechaza el escaneo si alguna IP es privada, local, de enlace local (incluido 169.254.169.254) o reservada. TLS y HTTP se conectan a la IP ya validada (sin segunda resolución: no hay DNS rebinding), con 8 s de timeout, sin seguir redirecciones y sin leer el cuerpo. DKIM se busca en selectores habituales. Se escanea al agregar el dominio (cola `scans`), con «Escanear ahora» y en el job diario. El límite de dominios es el del plan (o `maxDomainsOverride`).

## D-28 · Chequeos como evidencia y tareas

Cada chequeo respalda uno o más controles del Anexo A (`CHECKS[].controls`, derivado) y genera una evidencia `check:<clave>`: cumple si todos los objetivos (dominios, equipos, repositorios) pasan; sin objetivos queda «faltante». Por eso A.8.24 ya no se cumple solo con la política de criptografía: además exige TLS y HSTS correctos. Cada resultado en falla crea una tarea automática (prioridad según severidad) que se cierra sola al pasar. Un equipo sin reportar en 30 días deja sus chequeos «sin datos». Las credenciales de integraciones se guardan cifradas con AES-256-GCM (`ENCRYPTION_KEY`), nunca se devuelven por la API y se borran al desconectar.

## D-29 · Reporte público y enlaces compartidos

`/trust/:slug` no requiere sesión. La vista se arma en `core/services/trust-public.ts` con el cliente sin alcance, filtrando explícitamente por la organización del reporte, y devuelve un DTO campo por campo: perfil, normas incluidas con código, título y estado de cada control (nunca texto normativo, D-04), documentos aprobados según visibilidad, medidas y FAQ. Acceso: reporte publicado, o enlace compartido válido (no revocado ni vencido; vence en 24 h, 7 días o nunca). Un enlace da acceso aunque el reporte esté en borrador y permite descargar documentos «a solicitud» y «con NDA»; sin enlace solo los públicos. El token se guarda como hash, se muestra una sola vez y cada visita suma al contador con la IP hasheada (con `AUTH_SECRET` como sal). La página es `noindex` y `no-referrer` para no filtrar el token.

## D-30 · Paquete de auditoría sin dependencias

El ZIP se genera con un escritor propio (`core/lib/zip.ts`, sin compresión, nombres UTF-8, rutas saneadas contra `..`): `indice.csv` con una fila por evidencia, `LEEME.txt` y la versión vigente de cada documento aprobado bajo `documentos/<código>/`. Se genera en la petición (`POST /api/v1/audit/export`, límite 5 cada 5 min) y queda registrado en `AuditExport` y el audit log. Si un paquete llega a ser grande, se moverá a un job del worker.

## D-31 · Dispositivos conectados a Bitdefender GravityZone ✅ decidido

Decisión del propietario: el módulo Dispositivos se alimenta de **Bitdefender GravityZone** (proveedor `mdm`). Se conecta con la URL de la consola y una API key con acceso a la Network API (HTTP Basic, la clave como usuario; JSON-RPC 2.0 en `/api/v1.0/jsonrpc/network/computers`, según la documentación pública de GravityZone). Se usan `getEndpointsList` (solo administrados, 100 por página, hasta 1000 equipos) y `getManagedEndpointDetails` por equipo, espaciando las llamadas (~8 por segundo, por debajo del límite de 10/s) y reintentando una vez ante HTTP 429. El host se valida como público y la conexión se fija a la IP validada con TLS verificado contra el hostname (mismo criterio que D-27).

Mapeo a los chequeos: **antimalware** = módulo antimalware activo y equipo no infectado; **actualizado** = ni producto ni firmas desactualizados; **cifrado** = módulo de cifrado de GravityZone activo (aproximación: ese método no informa el estado del volumen); **bloqueo de pantalla**: GravityZone no lo informa, queda «Sin datos». Se sincroniza al conectar, con «Sincronizar» y en el job diario; los equipos que desaparecen de la consola se quitan del inventario y, al desconectar, se quitan todos los importados. La API de ingesta queda como alternativa para equipos fuera de GravityZone. **Pendiente:** probar contra una consola real (no tengo credenciales).

## D-32 · GravityZone: importación en segundo plano y cifrado sin dato

Con datos reales (27 equipos) la conexión tardaba ~33 s porque importaba dentro de la petición. Ahora «Conectar» solo valida la API key con una llamada (`getEndpointsList`, 1 equipo), guarda la integración y el worker importa (`integration.sync_requested`); «Sincronizar» también va al worker, y las pantallas muestran «Sincronizando…» y se refrescan solas. Además, todos los equipos marcaban «Disco cifrado: falla» porque el módulo de cifrado de GravityZone estaba apagado: eso significa que GravityZone no administra el cifrado, no que el disco esté sin cifrar (puede haber FileVault o BitLocker). Ahora solo el módulo activo cuenta como «sí» y apagado queda «sin dato», sin generar tareas falsas. El usuario de cada equipo se asigna a mano en Dispositivos y las sincronizaciones no lo pisan.

## D-33 · Capacitaciones por enlace único y certificado propio

Cada asignación tiene un token (solo se guarda el hash) que llega por correo; `/t/:token` no requiere cuenta, es `noindex`/`no-referrer` y tiene límite de intentos. Las preguntas se envían sin la respuesta correcta y la corrección es del servidor; se puede reintentar hasta aprobar. Al aprobar se genera un certificado PDF (escritor propio, `core/lib/pdf.ts`) que queda como archivo de la organización. Reenviar el enlace genera un token nuevo e invalida el anterior. El cuestionario de capacitaciones propias se escribe como texto plano (`*` correcta, `-` incorrecta). La capacitación base del catálogo es contenido propio.

## D-34 · Incidentes y pentesting

Incidentes: código `INC{n}-{año}`, etapas solo hacia adelante (se pueden saltar) y cierre con lecciones aprendidas obligatorias; ingesta desde SIEM/EDR con token `incidents`. Pentesting: el puntaje CVSS manda sobre la severidad declarada (rangos de CVSS v3/v4) y el vector se valida. Tareas automáticas: capacitación vencida con personas pendientes, hallazgo abierto (prioridad por severidad) e incidente sin responsable.

## D-35 · Notificaciones

Las crea el worker a partir de eventos de dominio (nunca en la petición del usuario): tarea asignada a otra persona (incluidas las automáticas con responsable por regla), incidente crítico o alto (owners, admins y responsable), documento vencido (dueño y owners/admins) y falla de una integración al pasar a error (owners y admins). Siempre aparecen en la campana; el correo se envía salvo que la persona apague ese tipo en `/notifications`. Un mismo evento puede notificar y recalcular cumplimiento (el despachador ejecuta ambos).

## D-36 · Recordatorios de capacitación

El job diario reenvía el enlace a quienes no aprobaron, cada 3 días y como máximo 3 veces. Como solo se guarda el hash del token, cada recordatorio genera un enlace nuevo y el anterior deja de servir (el correo lo indica).

## D-37 · Revisión final de seguridad y accesibilidad

- Todas las rutas de `/api/v1` pasan por `withContext` (sesión, permiso, límite) salvo las públicas intencionales: salud, autenticación, ingesta con token, `/t/:token` y `/trust/:slug`.
- Los cuerpos JSON de las rutas públicas o con token se leen con tope de tamaño mientras se reciben (`readJsonLimited`), sin confiar en `Content-Length`.
- Accesibilidad: test automático con axe (WCAG 2.1 A/AA) sobre las 19 pantallas principales, que falla ante violaciones graves o críticas. Se corrigió el nombre accesible del menú de usuario (WCAG 2.5.3).
- Las consultas dentro de transacciones usan `inSequence` en todos los servicios (D-21 completado).

## D-38 · Evidencias por control (capturas y archivos)

Cada control (y cláusula) tiene una página de evidencias (`/compliance/controls/:id`, enlazada desde Cumplimiento y Auditoría) donde se cargan capturas (PNG/JPG), PDF u otros archivos con título, descripción y vigencia opcional. Hay **evidencias sugeridas para los 93 controles** (`packages/catalog/src/evidence-suggestions.ts`, contenido propio) y se pueden crear evidencias libres. Owner/admin las aprueban; al aprobarse y asociarse a una evidencia requerida del control, la **cumplen** mientras estén vigentes, sea cual sea su tipo (documento, matriz, chequeo…), lo que permite respaldar con capturas lo que aún no se automatiza. Cambiar el contenido o agregar archivos las devuelve a borrador. Sin asociar, quedan como respaldo. Aparecen en Auditoría y en el ZIP (`evidencias/<código>/`). Tablas nuevas `ControlEvidence` y `ControlEvidenceFile`, con RLS.

## D-39 · Todas las integraciones activas, con inicio de sesión donde se puede ✅ decidido

Decisión del propietario: todas las integraciones quedan activas y se conectan con **inicio de sesión (OAuth 2.0)** cuando el proveedor lo permite: GitHub, Google Workspace, Google Cloud, Microsoft 365, Azure, Slack y Jira. Flujo authorization code con PKCE (donde se admite), `state` firmado con HMAC y vencimiento, verificado contra una cookie httpOnly y contra la sesión (organización y usuario); tokens cifrados con AES-256-GCM y renovados con el refresh token (se guardan los rotados). La primera sincronización corre en el worker. **AWS** no tiene OAuth: se conecta con un rol de IAM de solo lectura (`SecurityAudit`) que confía en la cuenta de la plataforma con un ExternalId único por organización; sin claves del cliente. **GravityZone** solo admite API key. Cada proveedor necesita una app registrada por el dueño del producto (`docs/INTEGRACIONES.md`); mientras falten sus variables, la tarjeta explica qué falta. Chequeos nuevos (19) en `packages/catalog/src/checks.ts`. **Pendiente:** probar cada proveedor con cuentas reales.

## D-41 · AWS en un clic con CloudFormation

AWS no tiene OAuth, así que la conexión más simple es una plantilla de CloudFormation (`infra/aws/panoptes-security-audit.yaml`) que crea el rol `PanoptesSecurityAudit` con la política `SecurityAudit` y la confianza en la cuenta de la plataforma con el ExternalId de la organización. El botón «Crear rol en AWS (1 clic)» abre la consola con la plantilla y los parámetros prellenados (_quick-create_); AWS exige que la plantilla esté en S3 (`AWS_CFN_TEMPLATE_URL`, se valida que sea una URL de S3). Como el rol tiene nombre fijo, el cliente solo escribe su número de cuenta (también acepta un ARN). Sin la URL, se descarga la plantilla ya prellenada.

## D-40 · Chequeos de fuentes no conectadas no cuentan

Las evidencias de chequeos automáticos solo cuentan para un control si esa fuente está en uso (hay resultados del chequeo). Así no se exige conectar herramientas que la organización no usa (p. ej. A.8.5 no queda incumplido por no tener Slack). Una evidencia cargada y aprobada para ese chequeo sí cuenta. Consecuencia: conectar una herramienta puede bajar el porcentaje si revela fallas (es el comportamiento buscado).

## Evidencias derivadas ⚠ requiere tu revisión

Las 129 evidencias del catálogo son `derivada: true`: las generamos a partir del plan de implementación (`packages/catalog/src/implementation.ts`), no las dicta la norma. Regla: **cada cláusula o control que cubre una actividad exige el documento final aprobado y vigente de esa actividad** (`sourceType: document`, revisión cada 12 meses). Código `8.24-E1` para controles y `C6.1.2-E1` para cláusulas; si un requisito lo cubren dos actividades, tiene `E1` y `E2` y necesita ambas.

**Evidencias de matriz (Fase 3, 10 más, `derivada: true`)**, definidas en `MATRIX_EVIDENCES`:

| Requisito              | Evidencia                      | Se cumple cuando                                                                                                            |
| ---------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| A.5.9, A.5.12          | Inventario de activos completo | todos los activos tienen clasificación, criticidad y dueño (y hay al menos uno)                                             |
| 6.1.2, 6.1.3, 8.2, 8.3 | Matriz de riesgos              | todos los riesgos tienen dueño, valoración inherente, tratamiento, controles si se mitigan y riesgo residual                |
| A.5.15, A.5.18, A.6.5  | Matriz de accesos              | todo acceso tiene evidencia de alta, las personas dadas de baja no tienen accesos activos y toda revocación tiene evidencia |
| A.5.18                 | Revisión de accesos            | hay una campaña cerrada en los últimos 120 días                                                                             |

**Evidencias de chequeo (Fase 5, 28 más):** una por chequeo y control según `CHECKS` en `packages/catalog/src/checks.ts` (D-28). **Evidencias de la Fase 7 (6 más, `OPERATIONAL_EVIDENCES`):** A.6.3 y 7.3 (90 % del personal activo con una capacitación aprobada en 12 meses), A.5.26 (incidentes con responsable), A.5.27 (lecciones en los incidentes cerrados), A.8.8 (sin hallazgos críticos o altos abiertos) y A.8.29 (pentest informado en 12 meses).
