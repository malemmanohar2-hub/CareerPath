import { AlertCircle, CheckCircle2, Info, TriangleAlert } from 'lucide-react'

const TONES = {
  error: { icon: AlertCircle, cls: 'border-red-200 bg-red-50 text-red-900' },
  success: { icon: CheckCircle2, cls: 'border-emerald-200 bg-emerald-50 text-emerald-900' },
  info: { icon: Info, cls: 'border-sky-200 bg-sky-50 text-sky-900' },
  warning: { icon: TriangleAlert, cls: 'border-amber-200 bg-amber-50 text-amber-900' },
}

export default function Alert({ tone = 'info', title, children, className = '' }) {
  const { icon: Icon, cls } = TONES[tone]
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`flex gap-3 rounded-xl border p-3.5 text-sm ${cls} ${className}`}>
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <div>
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? 'mt-0.5' : ''}>{children}</div>}
      </div>
    </div>
  )
}
