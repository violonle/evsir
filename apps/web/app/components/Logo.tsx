/** Supplied EVSir logo; inverted in dark mode to preserve contrast. */
export function BrandLogo({ className = "" }: { className?: string }) {
  return <img src="/evsir-logo.png" width={1643} height={557} alt="电仕 EVSir 科技·智能·出行" className={`brand-logo block h-auto ${className}`} />;
}

// EVSir wordmark with a smaller, muted version suffix, plus the small ring used as a loader.
export function Wordmark({ size = 22, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`editorial-headline inline-flex items-baseline justify-center gap-[0.1em] text-center font-normal leading-none tracking-[-0.04em] ${className}`} style={{ fontSize: size }} aria-label="EVSir V2.0" role="img">
      <span aria-hidden="true">EVSir</span>
      <span aria-hidden="true" className="text-ink-4" style={{ fontFamily: "var(--font-sans)", fontSize: 12, letterSpacing: "normal" }}>V2.0</span>
    </span>
  );
}

/** A ring with a dot; spinning, it is the loader. */
export function RingMark({ className = "", spinning = false }: { className?: string; spinning?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <g style={spinning ? { transformOrigin: "12px 12px", animation: "spin-slow 1.1s linear infinite" } : undefined}>
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="42 15" />
      </g>
      <circle cx="12" cy="12" r="2.6" fill="currentColor" />
    </svg>
  );
}
