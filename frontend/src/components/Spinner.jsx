import { Loader2 } from 'lucide-react'

export default function Spinner({ className = 'h-5 w-5' }) {
  return <Loader2 className={`animate-spin ${className}`} aria-hidden />
}

export function FullPageSpinner({ label = 'Loading...' }) {
  return (
    <div className="flex min-h-screen items-center justify-center" role="status" aria-label={label}>
      <Spinner className="h-8 w-8 text-navy-600" />
    </div>
  )
}
