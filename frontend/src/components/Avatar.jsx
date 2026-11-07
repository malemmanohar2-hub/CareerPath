const PALETTE = [
  ['#1b75c4', '#7cc4fb'], ['#5b4bd8', '#a79cff'], ['#0f766e', '#5eead4'], ['#b45309', '#fcd34d'],
  ['#be185d', '#f9a8d4'], ['#273f6c', '#97b0d8'], ['#047857', '#6ee7b7'],
]

function hash(text) {
  let h = 0
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) >>> 0
  return h
}

/** Initial-letter avatar with a stable gradient derived from the name (same name = same colours everywhere). */
export default function Avatar({ name = '?', size = 'md', rounded = 'xl', className = '' }) {
  const [from, to] = PALETTE[hash(name) % PALETTE.length]
  const dims = { sm: 'h-8 w-8 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-14 w-14 text-lg', xl: 'h-20 w-20 text-2xl' }[size]
  const shape = { lg: 'rounded-lg', xl: 'rounded-xl', '2xl': 'rounded-2xl', full: 'rounded-full' }[rounded] || 'rounded-xl'
  const initials = name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?'
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${shape} font-bold text-white shadow-sm ${dims} ${className}`}
      style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` }}
      aria-hidden
    >
      {initials}
    </span>
  )
}
