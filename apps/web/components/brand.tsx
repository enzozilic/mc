/**
 * Marca Panoptes: inspirada en Argus Panoptes, el gigante de los cien ojos que nunca
 * dormía. Un ojo central vigila y una corona de ojos menores lo rodea: muchas miradas,
 * una sola guardia.
 */
export function BrandMark({ className = 'size-7' }: { className?: string }) {
  const ring = Array.from({ length: 8 }, (_, i) => {
    const a = (Math.PI * 2 * i) / 8 - Math.PI / 2;
    return { x: 32 + Math.cos(a) * 20, y: 32 + Math.sin(a) * 20 };
  });
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="var(--brand-bg, #15191b)" />
      {ring.map((p, i) => (
        <circle
          key={i}
          cx={p.x.toFixed(2)}
          cy={p.y.toFixed(2)}
          r="2.6"
          fill="var(--brand-dots, #34d399)"
          opacity={i % 2 ? 0.55 : 1}
        />
      ))}
      <path
        d="M17 32c4.5-7 9.5-10.5 15-10.5S42.5 25 47 32c-4.5 7-9.5 10.5-15 10.5S21.5 39 17 32Z"
        fill="#eceff0"
      />
      <circle cx="32" cy="32" r="6.5" fill="#047857" />
      <circle cx="32" cy="32" r="2.8" fill="#04140d" />
      <circle cx="34.2" cy="29.8" r="1.3" fill="#eceff0" />
    </svg>
  );
}
