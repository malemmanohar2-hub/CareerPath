import Alert from './Alert'
import Button from './Button'
import { PageSkeleton } from './Skeleton'

/** Standard loading / error wrapper for data-driven pages. Shows a skeleton, not a spinner, so layout does not jump. */
export default function LoadState({ loading, error, onRetry, children }) {
  if (loading) return <PageSkeleton />
  if (error) {
    return (
      <Alert tone="error" title="Could not load this page">
        <p>{error}</p>
        {onRetry && <Button variant="secondary" className="mt-3 !py-1.5" onClick={onRetry}>Try again</Button>}
      </Alert>
    )
  }
  return children
}
