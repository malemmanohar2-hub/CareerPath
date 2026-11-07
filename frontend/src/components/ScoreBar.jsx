/** Colour for a 0-100 score: green is strong, amber middling, red weak. Matches the progress ring's thresholds. */
export function scoreTone(score) {
  if (score == null) return { bar: 'bg-slate-300', text: 'text-slate-500' }
  if (score >= 75) return { bar: 'bg-emerald-500', text: 'text-emerald-700' }
  if (score >= 50) return { bar: 'bg-amber-500', text: 'text-amber-700' }
  return { bar: 'bg-red-500', text: 'text-red-700' }
}

/** Horizontal 0-100 meter with the number beside it. A null score reads "Not scored" instead of an empty bar. */
export default function ScoreBar({ score, label, compact = false }) {
  const tone = scoreTone(score)
  const pct = score == null ? 0 : Math.max(0, Math.min(100, score))
  return (
    <div className="flex items-center gap-2.5">
      <div className={`${compact ? 'h-1.5 w-16' : 'h-2 flex-1'} overflow-hidden rounded-full bg-slate-200`}
        role="meter" aria-label={label || 'Score'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={score ?? undefined}
        aria-valuetext={score == null ? 'Not scored' : `${score} out of 100`}>
        <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${pct}%`, transition: 'width 0.5s ease-out' }} />
      </div>
      <span className={`${compact ? 'w-7 text-xs' : 'w-20 whitespace-nowrap text-sm'} shrink-0 text-right font-semibold tabular-nums ${tone.text}`}>
        {score == null ? (compact ? '–' : 'Not scored') : score}
      </span>
    </div>
  )
}
