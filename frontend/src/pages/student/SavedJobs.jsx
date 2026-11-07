import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bookmark } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import LoadState from '../../components/LoadState'
import EmptyState from '../../components/EmptyState'
import JobCard, { isOpen } from '../../components/JobCard'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { studentJobService } from '../../services/jobService'

/** Jobs the student bookmarked. Unsaving a job takes it off this page straight away. */
export default function SavedJobs() {
  useDocumentTitle('Saved jobs')
  const { data, loading, error, reload } = useAsync(studentJobService.saved)
  const [removed, setRemoved] = useState(() => new Set())
  useEffect(() => { setRemoved(new Set()) }, [data])

  const shown = (data || []).filter((v) => !removed.has(v.job.id))
  const closed = shown.filter((v) => !isOpen(v.job)).length
  const forget = (id) => (stillSaved) => { if (!stillSaved) setRemoved((r) => new Set(r).add(id)) }

  return (
    <>
      <PageHeader title="Saved jobs" subtitle="Roles you bookmarked to look at again before the deadline." />
      <LoadState loading={loading} error={error} onRetry={reload}>
        {shown.length === 0 ? (
          <EmptyState icon={Bookmark} title="No saved jobs yet" description="Tap the bookmark on any job to keep it here."
            action={<Link to="/student/jobs" className="btn btn-primary">Browse jobs</Link>} />
        ) : (
          <>
            {closed > 0 && <p className="mb-4 text-sm text-slate-500">{closed} of these {closed === 1 ? 'is' : 'are'} no longer accepting applications.</p>}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {shown.map((v) => <JobCard key={v.job.id} view={v} onSavedChange={forget(v.job.id)} />)}
            </div>
          </>
        )}
      </LoadState>
    </>
  )
}
