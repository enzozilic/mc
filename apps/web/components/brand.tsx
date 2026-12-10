/**
 * Marca Panoptes: inspirada en Argus Panoptes, el gigante de los cien ojos que nunca
 * dormía. Un ojo abierto con un iris de seis segmentos (las muchas miradas en una sola
 * guardia). Formas gruesas en una grilla de 32 para que se lea nítido desde 16 px.
 */
export function BrandMark({ className = 'size-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      aria-hidden="true"
      shapeRendering="geometricPrecision"
    >
      <rect width="32" height="32" rx="8" fill="var(--brand-bg, #047857)" />
      <path
        d="M4 16C7.6 10.4 11.6 8 16 8s8.4 2.4 12 8c-3.6 5.6-7.6 8-12 8s-8.4-2.4-12-8Z"
        fill="#ffffff"
      />
      <circle cx="16" cy="16" r="6" fill="var(--brand-dots, #34d399)" />
      <circle
        cx="16"
        cy="16"
        r="4.2"
        fill="none"
        stroke="var(--brand-bg, #047857)"
        strokeWidth="1.6"
        strokeDasharray="2.2 2.2"
      />
      <circle cx="16" cy="16" r="2.4" fill="#0d1011" />
    </svg>
  );
}
