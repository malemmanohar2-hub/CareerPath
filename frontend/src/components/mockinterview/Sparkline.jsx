import { sparklinePoints, trendDescription } from '../../utils/mockInterview'

/**
 * A tiny score trend (pure SVG, no library). `scores` are 0-100 values, oldest first. The picture is described to assistive
 * technology by a sentence that lists the numbers, so nothing depends on seeing the line.
 */
export default function Sparkline({ scores, width = 132, height = 40 }) {
  const pts = sparklinePoints(scores, width, height)
  if (pts.length === 0) return null
  const line = pts.map(([x, y]) => `${x},${y}`).join(' ')
  const [lx, ly] = pts[pts.length - 1]
  const last = scores[scores.length - 1]
  const color = last >= 80 ? '#10b981' : last >= 50 ? '#2b8fe0' : '#f59e0b'
  return (
    <svg role="img" aria-label={trendDescription(scores)} width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="max-w-full overflow-visible">
      {pts.length > 1 && <polyline points={line} fill="none" stroke={color} strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />}
      {pts.slice(0, -1).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2" fill={color} opacity="0.55" />)}
      <circle cx={lx} cy={ly} r="4" fill={color} stroke="white" strokeWidth="1.5" />
    </svg>
  )
}
