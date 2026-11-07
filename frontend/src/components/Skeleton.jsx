/** Shimmering placeholder blocks shown while data loads (calmer than a spinner and avoids layout jumps). */
export function Skeleton({ className = 'h-4 w-full' }) {
  return <div className={`skeleton ${className}`} aria-hidden />
}

export function CardSkeleton({ lines = 3 }) {
  return (
    <div className="card p-5" aria-hidden>
      <Skeleton className="h-5 w-1/2" />
      <div className="mt-4 space-y-2.5">
        {Array.from({ length: lines }).map((_, i) => <Skeleton key={i} className={`h-3.5 ${i === lines - 1 ? 'w-2/3' : 'w-full'}`} />)}
      </div>
    </div>
  )
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <div className="card overflow-hidden" aria-hidden>
      <div className="border-b border-slate-100 bg-slate-50 px-4 py-3"><Skeleton className="h-3 w-1/3" /></div>
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-4">
            <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-1/3" /><Skeleton className="h-3 w-1/4" /></div>
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  )
}

export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>
      <CardSkeleton lines={5} />
      <span className="sr-only">Loading</span>
    </div>
  )
}
