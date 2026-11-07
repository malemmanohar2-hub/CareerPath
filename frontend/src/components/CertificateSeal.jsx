import { useId } from 'react'

const POINTS = Array.from({ length: 28 }, (_, i) => {
  const a = (Math.PI * 2 * i) / 28
  const r = i % 2 === 0 ? 76 : 70
  return `${(80 + Math.cos(a) * r).toFixed(1)},${(80 + Math.sin(a) * r).toFixed(1)}`
}).join(' ')

/** The "Verified by CampusHire" seal, drawn in SVG so it stays sharp on screen and on paper. Fixed colours: it must look the same in dark mode. */
export default function CertificateSeal({ className = '' }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <svg viewBox="0 0 160 160" className={className} role="img" aria-label="Verified by CampusHire seal">
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2f4d86" />
          <stop offset="1" stopColor="#14223d" />
        </linearGradient>
        <path id={`${id}p`} d="M80 80 m-50 0 a50 50 0 1 1 100 0 a50 50 0 1 1 -100 0" />
      </defs>
      <polygon points={POINTS} fill={`url(#${id}g)`} />
      <circle cx="80" cy="80" r="62" fill="none" stroke="#7cc4fb" strokeWidth="1.5" />
      <circle cx="80" cy="80" r="41" fill="none" stroke="#7cc4fb" strokeWidth="1" strokeDasharray="2 3" />
      <text fill="#e3eaf5" fontSize="10.5" fontWeight="700" letterSpacing="2.2" fontFamily="Inter, system-ui, sans-serif">
        <textPath href={`#${id}p`} startOffset="0">VERIFIED BY CAMPUSHIRE • PLACEMENT CREDENTIAL •</textPath>
      </text>
      <circle cx="80" cy="80" r="30" fill="#2b8fe0" />
      <path d="M65 81.5 76 92.5 97 68" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
