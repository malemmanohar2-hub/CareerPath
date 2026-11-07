import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

export const CHART_COLORS = { blue: '#2b8fe0', navy: '#273f6c', green: '#10b981', amber: '#f59e0b', red: '#ef4444', violet: '#6d5ef0', slate: '#94a3b8' }

const tooltipStyle = { borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 10px 30px -10px rgba(20,34,61,.25)', fontSize: 12 }

/** Donut chart. data: [{ name, value, color }]. Zero-value slices are hidden; an all-zero set shows a calm empty state. */
export function DonutChart({ data, height = 220, ariaLabel }) {
  const shown = data.filter((d) => d.value > 0)
  const total = data.reduce((s, d) => s + d.value, 0)
  if (total === 0) return <p className="py-10 text-center text-sm text-slate-500" role="img" aria-label={ariaLabel}>No data yet</p>
  return (
    <div role="img" aria-label={ariaLabel} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={shown} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="88%" paddingAngle={shown.length > 1 ? 3 : 0} stroke="none">
            {shown.map((d) => <Cell key={d.name} fill={d.color} />)}
          </Pie>
          <Tooltip contentStyle={tooltipStyle} />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Vertical bar chart. data: [{ name, value, color }]. */
export function SimpleBarChart({ data, height = 220, ariaLabel }) {
  if (data.every((d) => d.value === 0)) return <p className="py-10 text-center text-sm text-slate-500" role="img" aria-label={ariaLabel}>No data yet</p>
  return (
    <div role="img" aria-label={ariaLabel} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#64748b' }} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#94a3b8' }} />
          <Tooltip cursor={{ fill: 'rgba(148,163,184,.12)' }} contentStyle={tooltipStyle} />
          <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={44}>
            {data.map((d) => <Cell key={d.name} fill={d.color || CHART_COLORS.blue} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

const TREND_SERIES = [
  { key: 'applications', name: 'Applications', color: CHART_COLORS.blue },
  { key: 'placements', name: 'Placements', color: CHART_COLORS.green, dash: '5 4' },
]

/**
 * Line chart over time. data: [{ label, <series key>: number }]. series: [{ key, name, color, dash? }].
 * The second line is dashed so the two series differ by more than colour. An all-zero set shows a calm empty state.
 */
export function TrendChart({ data, series = TREND_SERIES, height = 260, ariaLabel }) {
  const empty = data.every((d) => series.every((s) => !(d[s.key] > 0)))
  if (empty) return <p className="py-10 text-center text-sm text-slate-500" role="img" aria-label={ariaLabel}>No data yet</p>
  return (
    <div role="img" aria-label={ariaLabel} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="rgba(148,163,184,.25)" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#64748b' }} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#94a3b8' }} />
          <Tooltip contentStyle={tooltipStyle} />
          <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
          {series.map((s) => (
            <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2.5} strokeDasharray={s.dash}
              dot={{ r: 3, fill: s.color, strokeWidth: 0 }} activeDot={{ r: 5 }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Horizontal bar chart with the value printed at the end of each bar. data: [{ name, value, color }]. Height grows with the number of rows. */
export function HorizontalBarChart({ data, height, ariaLabel, labelWidth = 120 }) {
  if (data.every((d) => !(d.value > 0))) return <p className="py-10 text-center text-sm text-slate-500" role="img" aria-label={ariaLabel}>No data yet</p>
  const h = height ?? Math.max(160, data.length * 34 + 16)
  return (
    <div role="img" aria-label={ariaLabel} style={{ height: h }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 32, left: 0, bottom: 4 }}>
          <XAxis type="number" allowDecimals={false} hide />
          <YAxis type="category" dataKey="name" width={labelWidth} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#64748b' }} interval={0} />
          <Tooltip cursor={{ fill: 'rgba(148,163,184,.12)' }} contentStyle={tooltipStyle} />
          <Bar dataKey="value" radius={[0, 8, 8, 0]} maxBarSize={22}>
            {data.map((d) => <Cell key={d.name} fill={d.color || CHART_COLORS.blue} />)}
            <LabelList dataKey="value" position="right" style={{ fontSize: 12, fill: '#64748b', fontWeight: 600 }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
