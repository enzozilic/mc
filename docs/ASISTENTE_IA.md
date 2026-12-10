# Asistente IA — Worker propio en Cloudflare

El asistente flotante («Asistente IA») responde dudas de ISO/IEC 27001 y NMX usando
**Gemma** en **Workers AI**, a través de **AI Gateway**, desde un **Worker propio**.

```
Navegador ──► Panoptes (Next.js) ──► Worker «panoptes-assistant» ──► AI Gateway ──► Workers AI (Gemma)
              /api/v1/assistant       Bearer ASSISTANT_SECRET
```

- **Panoptes** autentica al usuario, aplica permisos (`search:use`) y límites
  (20 preguntas por minuto), y agrega instrucciones y un resumen del estado de la
  organización (solo lo que el rol ya ve en el Centro de mando).
- **El Worker** (`apps/ai-worker`) solo acepta llamadas con el secreto compartido;
  el navegador nunca lo conoce. Devuelve la respuesta en streaming como texto plano.
- **AI Gateway** registra cada llamada (con el metadato `app: panoptes`), permite
  caché, límites de tasa y ver costos.

## Requisitos

- Cuenta de Cloudflare con **Workers Paid**: Gemma 4 es uno de los modelos que lo exige.
- Modelo por defecto: `@cf/google/gemma-4-26b-a4b-it` (Gemma 3 fue deprecado). Se cambia en
  `apps/ai-worker/wrangler.jsonc` → `vars.MODEL`.

## Pasos

1. **Crear el AI Gateway.** En el panel de Cloudflare: *AI → AI Gateway → Create gateway*,
   con el nombre `panoptes` (o cambia `vars.GATEWAY_ID`). Activa *Logs*; opcionalmente
   *Rate limiting* y *Caching*.
2. **Iniciar sesión con Wrangler** (una vez):
   ```bash
   pnpm --filter @atalaya/ai-worker exec wrangler login
   ```
3. **Desplegar el Worker:**
   ```bash
   pnpm --filter @atalaya/ai-worker run deploy
   ```
   Wrangler imprime la URL, por ejemplo `https://panoptes-assistant.<tu-subdominio>.workers.dev`.
4. **Crear el secreto compartido:**
   ```bash
   openssl rand -hex 32
   pnpm --filter @atalaya/ai-worker exec wrangler secret put ASSISTANT_SECRET
   ```
   (pega el valor generado cuando lo pida).
5. **Configurar Panoptes** en `.env` (o en las variables del servidor):
   ```
   AI_WORKER_URL=https://panoptes-assistant.<tu-subdominio>.workers.dev
   AI_WORKER_SECRET=<el mismo valor del paso 4>
   ```
   Reinicia el servidor web.
6. **Probar:** abre el botón ✦ abajo a la derecha y haz una pregunta. En *AI Gateway → Logs*
   verás la llamada.

## Velocidad y razonamiento

Gemma 4 razona antes de responder si se le permite, y eso puede retrasar la primera palabra
entre 30 y 60 segundos. Por eso el Worker lo desactiva (`THINKING: "false"` en
`wrangler.jsonc`, que envía `chat_template_kwargs.enable_thinking: false`). Así la primera
palabra llega en 0,5–3 s y una respuesta completa tarda ~10 s. Para respuestas más
elaboradas a costa de esperar más, cambia a `"true"` y vuelve a desplegar.

## Comprobaciones rápidas

```bash
curl https://panoptes-assistant.<tu-subdominio>.workers.dev/health   # {"ok":true}
curl -X POST https://panoptes-assistant.<tu-subdominio>.workers.dev/chat   # 401 sin secreto
```

## Desarrollo

- `pnpm --filter @atalaya/ai-worker test`: pruebas del Worker (validación, secreto, streaming).
- `pnpm --filter @atalaya/ai-worker run dev:cf`: `wrangler dev`. El binding `AI` usa la
  cuenta remota, así que requiere `wrangler login`.
