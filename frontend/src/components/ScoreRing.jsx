import useCountUp from '../hooks/useCountUp'

/**
 * Big circular score (SVG) that fills and counts up when it appears. value 0-100 (or 0-`max` with a different scale, e.g. max={10} for a
 * score out of ten). Same colour thresholds as ProgressRing. `textClass` overrides the size of the number (small rings).
 */
export default function ScoreRing({ value, max = 100, size = 160, stroke = 13, label = 'Score', caption, unit = '%', textClass }) {
  const pct = Math.max(0, Math.min(100, Math.round(((Number(value) || 0) / max) * 100)))
  const shown = useCountUp(pct, { duration: 1100 })
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const color = pct >= 80 ? '#10b981' : pct >= 50 ? '#2b8fe0' : '#f59e0b'
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}
      role="progressbar" aria-valuenow={max === 100 ? pct : Math.round(((Number(value) || 0) / max) * max)} aria-valuemin={0} aria-valuemax={max} aria-label={label}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" className="text-slate-200" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c - (c * shown) / 100} style={{ filter: `drop-shadow(0 0 6px ${color}55)` }} />
      </svg>
      <div className="absolute text-center">
        <p className={`${textClass || (size < 150 ? 'text-3xl' : 'text-4xl')} font-extrabold leading-none tabular-nums text-navy-900`}>{Math.round((shown * max) / 100)}{unit && <span className="text-xl font-bold">{unit}</span>}</p>
        {caption && <p className="mt-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-500">{caption}</p>}
      </div>
    </div>
  )
}
