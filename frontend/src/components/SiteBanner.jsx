import { Info } from 'lucide-react'
import usePublicSettings from '../hooks/usePublicSettings'

/** The placement office's notice (System settings > banner) as a slim bar. Plain text only; nothing is rendered when empty or unavailable. */
export default function SiteBanner() {
  const { settings } = usePublicSettings()
  const text = typeof settings?.banner === 'string' ? settings.banner.trim() : ''
  if (!text) return null
  return (
    <div role="status" className="flex items-start justify-center gap-2 border-b border-sky-200 bg-sky-50 px-4 py-2 text-center text-sm text-sky-900">
      <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p className="min-w-0 break-words">{text}</p>
    </div>
  )
}
