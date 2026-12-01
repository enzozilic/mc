/** Marca propia: atalaya (torre de vigía) con luz ámbar. */
export function BrandMark({ className = 'size-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="var(--primary)" />
      <path
        d="M32 10 44 54H20Z"
        fill="none"
        stroke="var(--primary-fg)"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path d="M24 26h16" stroke="var(--primary-fg)" strokeWidth="4" />
      <circle cx="32" cy="19" r="4" fill="var(--accent)" />
    </svg>
  );
}
