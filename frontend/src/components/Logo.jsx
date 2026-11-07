export default function Logo({ light = false, className = '' }) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <svg viewBox="0 0 32 32" className="h-9 w-9 drop-shadow-sm" aria-hidden>
        <defs>
          <linearGradient id={light ? 'lg-l' : 'lg-d'} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={light ? '#ffffff' : '#273f6c'} />
            <stop offset="1" stopColor={light ? '#dbeafe' : '#14223d'} />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="9" fill={`url(#${light ? 'lg-l' : 'lg-d'})`} />
        <path d="M8 20.5 16 9l8 11.5h-5.2L16 16.6 13.2 20.5z" fill="#2b8fe0" />
        <rect x="9" y="22" width="14" height="2.4" rx="1.2" fill={light ? '#14223d' : '#ffffff'} />
      </svg>
      <span className={`text-xl font-extrabold tracking-tight ${light ? 'text-white' : 'text-navy-900'}`}>
        Campus<span className="text-sky-500">Hire</span>
      </span>
    </div>
  )
}
