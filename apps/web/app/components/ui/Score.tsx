/** Compact, accessible score metadata for feed cards. */
export function ScoreLabel({ score, compact = false }: { score: number | null; compact?: boolean }) {
  if (score === null) return null;
  const value = Math.round(score);
  return (
    <span
      title={`AI 评分 ${value}/100`}
      aria-label={`AI 评分 ${value} 分`}
      className="inline-flex h-5 shrink-0 items-baseline gap-1.5 whitespace-nowrap"
    >
      {!compact && <span className="text-[11px] leading-none text-ink-3">AI 评分</span>}
      <span className="text-[13px] font-semibold leading-none tabular-nums text-accent">{value}</span>
    </span>
  );
}
