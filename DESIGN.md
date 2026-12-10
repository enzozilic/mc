# Sistema de diseño de Panoptes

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
| `bg` | `#F6F8F9` | `#0A1216` | Fondo de la app |
| `surface` | `#FFFFFF` | `#101B20` | Tarjetas, tablas, paneles |
| `surface-2` / `surface-3` | `#F0F4F5` / `#E5ECEE` | `#16242A` / `#1D2F36` | Hover, encabezados de tabla, esqueletos |
| `fg` | `#0E1C22` | `#E7EFF1` | Texto principal |
| `muted` / `subtle` | `#4B5D64` / `#6B7C83` | `#9AB0B6` / `#7F979E` | Texto secundario / terciario |
| `border` / `border-strong` | `#DFE6E9` / `#C5D1D5` | `#22343B` / `#2F474F` | Divisores / controles |
| `primary` (+`-hover`, `-soft`, `-fg`) | `#0E5A6B` | `#5BC0D4` | Acciones, enlaces, selección |
| `accent` | `#D9921F` | `#F2BC62` | Señal de marca, foco (`ring`) |
| `success` (+`-soft`) | `#17784A` | `#55C892` | Completado, cumple |
| `warning` (+`-soft`) | `#9A5B06` | `#F2BC62` | Atención, por vencer |
| `danger` (+`-soft`, `-fg`) | `#B42318` | `#F47A6C` | Error, vencido, destructivo |
| `info` (+`-soft`) | `#2563EB` | `#7AA7FF` | Información neutral |
| `sidebar*` | `#0B2A32`… | `#071A1F`… | Navegación lateral |

Todos los pares texto/fondo cumplen WCAG AA (4.5:1). Las pruebas `e2e/phase8-a11y.spec.ts`
lo verifican con axe en las vistas principales.

### Tipografía

- **Inter** (UI) y **JetBrains Mono** (códigos como `A1-2026`, `A.8.24`), cargadas con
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
| `Table`, `Th`, `Td` | Contenedor con scroll horizontal, hover de fila. |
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
- `RowAction`: acción por fila; con `confirm` abre un diálogo propio (no `window.confirm`).
- `Disclosure`: desplegable secundario (edición en fila, evidencias, opciones avanzadas).
- `Sidebar` / `MobileNav`: barra lateral fija en escritorio (colapsable) y cajón en móvil.

## Responsive

Breakpoints de Tailwind: `sm` 640 · `md` 768 · `lg` 1024 · `xl` 1280. La barra lateral
aparece desde `lg`; debajo, el botón ☰ abre el cajón. Las tablas hacen scroll dentro de su
contenedor y la página nunca tiene scroll horizontal.
