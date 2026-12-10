# Sistema de diseño de Panoptes

**Marca.** Panoptes toma su nombre de Argus Panoptes, el gigante de los cien ojos que nunca
dormía. El logo (`components/brand.tsx`, `app/icon.svg`) es un ojo abierto con un iris de seis
segmentos: muchas miradas, una sola guardia. Formas gruesas en una grilla de 32 para leerse
nítido desde 16 px; fondo esmeralda en claro y grafito en oscuro (`--brand-bg`, `--brand-dots`). Paleta esmeralda + grafito.

Guía breve para mantener la interfaz consistente. Los tokens viven en
`packages/ui/src/styles.css` y los componentes base en `packages/ui/src/components`.
La app (`apps/web`) solo consume tokens y componentes: **no se escriben colores en hex
dentro de los componentes**.

## Principios

1. **Una acción primaria por vista.** Va en la cabecera, a la derecha del título
   (`ModulePage actions`). El resto de acciones son `secondary` o `ghost`; las
   destructivas son `danger` y siempre piden confirmación con un diálogo.
2. **Altas y ediciones largas en panel lateral** (`ActionSheet`). En móvil el panel
   es una hoja inferior. Al guardar con éxito, el panel se cierra y aparece un toast.
3. **El color nunca es el único indicador.** Las insignias de estado llevan un punto
   y texto; los errores llevan icono y texto.
4. **Motion sutil y con significado** (150–300 ms) y siempre desactivable con
   `prefers-reduced-motion`.
5. **Densidad de herramienta de trabajo**: tablas de 14 px, lectura a 16 px, 12 px solo
   para metadatos.

## Tokens

### Color (claro / oscuro)

| Token (`bg-*`, `text-*`, `border-*`) | Claro | Oscuro | Uso |
|---|---|---|---|
| `bg` | `#F7F8F8` | `#0D1011` | Fondo de la app (grafito) |
| `surface` | `#FFFFFF` | `#141819` | Tarjetas, tablas, paneles |
| `surface-2` / `surface-3` | `#F1F3F3` / `#E6E9EA` | `#1B2022` / `#232A2C` | Hover, encabezados, esqueletos |
| `fg` | `#15191B` | `#ECEFF0` | Texto principal |
| `muted` / `subtle` | `#4B5458` / `#5B6569` | `#A3ACB0` / `#8D979B` | Texto secundario / terciario |
| `border` / `border-strong` | `#E1E5E6` / `#C8CFD1` | `#262D30` / `#343D40` | Divisores / controles |
| `primary` (+`-hover`, `-soft`, `-fg`) | `#047857` | `#34D399` | Esmeralda: acciones, enlaces, selección |
| `accent` / `ring` | `#10A06E` | `#34D399` | Señal de marca y foco |
| `success` (+`-soft`) | `#166534` | `#4ADE80` | Completado, cumple |
| `warning` (+`-soft`) | `#A15C07` | `#FBBF24` | Atención, por vencer |
| `danger` (+`-soft`, `-fg`) | `#B91C1C` | `#F87171` | Error, vencido, destructivo |
| `info` (+`-soft`) | `#1D4ED8` | `#93B4FF` | Información neutral |
| `sidebar*` | `#15191B`… | `#0A0C0D`… | Navegación lateral (grafito) |

Todos los pares texto/fondo cumplen WCAG AA (4.5:1). Las pruebas `e2e/phase8-a11y.spec.ts`
lo verifican con axe en las vistas principales.

### Tipografía

- **IBM Plex Sans** (UI) y **IBM Plex Mono** (códigos como `A1-2026`, `A.8.24`), cargadas con
  `next/font` en `app/layout.tsx` (sin saltos de diseño).
- Escala: 12 · 13 · 14 · 16 · 18 · 22 · 28 px. Títulos con `text-wrap: balance`.

### Espaciado, radios y sombras

- Espaciado en múltiplos de 4 px (escala de Tailwind): 4 · 8 · 12 · 16 · 24 · 32 · 48.
- Radios: `rounded-md` 6 px (controles) · `rounded-lg` 10 px (tarjetas) · `rounded-xl` 14 px (modales).
- Sombras: `shadow-xs` (tarjetas) · `shadow-sm` · `shadow-md` (menús) · `shadow-lg` (modales,
  toasts). En oscuro se apoyan en bordes.

### Motion

| Token | Duración | Uso |
|---|---|---|
| transiciones de hover/focus | 150 ms `ease-out` | Botones, enlaces, filas |
| `animate-fade-in` | 200 ms | Overlays, contenido de desplegables |
| `animate-scale-in` | 200 ms | Diálogos, menús |
| `animate-page-in` | 250 ms | Entrada de cada vista (fade + 8 px) |
| `animate-slide-in-right/left/up` | 250 ms | Panel lateral, cajón móvil, hoja inferior |
| `animate-toast-in` | 200 ms | Toasts |
| `animate-shimmer` | 1,4 s | Esqueletos de carga |

Curva base `--ease-out: cubic-bezier(.2,.8,.2,1)`. Con `prefers-reduced-motion: reduce`
todas las animaciones y transiciones se anulan (regla global en `styles.css`).

## Componentes (`@atalaya/ui`)

| Componente | Notas |
|---|---|
| `Button` / `buttonVariants` | Variantes `primary`, `secondary`, `ghost`, `danger`, `danger-ghost`, `accent`, `link`; tamaños `sm`, `md`, `lg`, `icon`, `icon-sm`; prop `loading`. |
| `ExplainedButton` | Botón deshabilitado que explica el motivo con un tooltip accesible. |
| `Input`, `Select`, `Textarea`, `Label` (`required`), `FieldHint`, `FieldError` | Foco con anillo, `aria-invalid` en rojo. |
| `Card`, `CardHeader`, `Stat` | Contenedores e indicadores. |
| `Badge` | Tonos `neutral`, `primary`, `success`, `warning`, `danger`, `info`; `dot` para no depender del color. |
| `Table`, `Th`, `Td` | Hover de fila; en móvil cada fila es una tarjeta (etiquetas tomadas de los `<th>`); `searchLabel` añade un buscador; `sticky` fija el encabezado. |
| `EmptyState` | Icono, título, descripción y acción. `compact` para dentro de tarjetas. |
| `Skeleton` | Esqueleto con brillo; respeta movimiento reducido. |
| `Dialog` + `DialogContent` | Confirmaciones y tareas cortas (Radix: foco atrapado, Esc, `aria-modal`). |
| `SheetContent` | Panel lateral / hoja inferior para formularios. |
| `DropdownMenu*` | Menús de acciones; `destructive` para eliminar. |
| `toast()` + `<Toaster />` | Región `aria-live`; `useApi` lo usa al guardar o fallar. |
| `Breadcrumb` | Migas de pan; acepta `LinkComponent` (next/link). |

### Componentes de la app (`apps/web/components`)

- `ModulePage`: migas, icono, título, descripción, ayuda y `actions` (acción primaria).
  Acepta `trail` para vistas de detalle.
- `ActionSheet`: botón que abre un `SheetContent`; el `EntityForm` interno lo cierra al guardar.
- `EntityForm`: formulario declarativo; dentro de un panel usa dos columnas y pie fijo.
- `RowMenu`: menú «⋯» con acciones secundarias de una fila (p. ej. eliminar, con confirmación).
- `RowAction`: acción por fila; con `confirm` abre un diálogo propio (no `window.confirm`).
- `Disclosure`: desplegable secundario (edición en fila, evidencias, opciones avanzadas).
- `Sidebar` / `MobileNav`: barra lateral fija en escritorio (colapsable) y cajón en móvil.

## Responsive

Breakpoints de Tailwind: `sm` 640 · `md` 768 · `lg` 1024 · `xl` 1280. La barra lateral
aparece desde `lg`; debajo, el botón ☰ abre el cajón. Las tablas hacen scroll dentro de su
contenedor y la página nunca tiene scroll horizontal.

## Tema

Claro, oscuro o sistema desde el menú de usuario. La elección se guarda en la cookie `theme`
y el servidor la aplica como `data-theme` en `<html>` (sin parpadeo ni scripts inline).

## Transiciones entre vistas

La navegación usa View Transitions (`<ViewTransition name="page">` en el layout de la app):
la vista saliente se desvanece en 120 ms y la nueva entra en 220 ms.
