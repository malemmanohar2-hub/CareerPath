/** Circular progress (SVG). value 0-100. Colour shifts from amber to blue to green as it fills. */
export default function ProgressRing({ value, size = 132, stroke = 11, label = 'Complete' }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const color = pct >= 80 ? '#10b981' : pct >= 50 ? '#2b8fe0' : '#f59e0b'
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}
      role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" className="text-slate-200" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c - (c * pct) / 100} style={{ transition: 'stroke-dashoffset 0.8s ease-out' }} />
      </svg>
      <div className="absolute text-center">
        <p className="text-3xl font-extrabold leading-none text-navy-900">{pct}<span className="text-lg font-bold">%</span></p>
        <p className="mt-1 text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
      </div>
    </div>
  )
}
