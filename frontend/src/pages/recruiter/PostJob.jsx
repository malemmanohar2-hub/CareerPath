import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import PageHeader from '../../components/PageHeader'
import JobForm from '../../components/JobForm'
import LoadState from '../../components/LoadState'
import Alert from '../../components/Alert'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { jobService } from '../../services/jobService'
import { recruiterService } from '../../services/recruiterService'
import { parseApiError } from '../../services/api'

/** Serves both /recruiter/jobs/new and /recruiter/jobs/:id/edit. */
export default function PostJob() {
  const { id } = useParams()
  const editing = !!id
  useDocumentTitle(editing ? 'Edit job' : 'Post a job')
  const toast = useToast()
  const navigate = useNavigate()
  const me = useAsync(recruiterService.me)
  const loaded = useAsync(() => (editing ? jobService.get(id) : Promise.resolve(null)))
  const [submitting, setSubmitting] = useState(null)

  const onSubmit = async (body, intent) => {
    setSubmitting(intent)
    try {
      if (editing) {
        await jobService.update(id, body)
        toast.success('Job updated.')
      } else {
        const created = await jobService.create(body)
        if (intent === 'publish') await jobService.setStatus(created.id, 'PUBLISHED')
        toast.success(intent === 'publish' ? 'Job published.' : 'Draft saved.')
      }
      navigate('/recruiter/jobs')
    } catch (e) {
      const err = parseApiError(e)
      if (!(err.status === 400 && err.fieldErrors.length)) toast.error(err.message) // field errors are shown next to the inputs
      throw e // JobForm maps field errors onto the form and swallows the rest
    } finally {
      setSubmitting(null)
    }
  }

  const blocked = me.data && !me.data.canPostJobs

  return (
    <>
      <PageHeader title={editing ? 'Edit job' : 'Post a job'} subtitle="Define the role and who is eligible. Eligibility is enforced on the server." />
      <LoadState loading={me.loading || loaded.loading} error={me.error || loaded.error} onRetry={() => { me.reload(); loaded.reload() }}>
        {blocked ? (
          <Alert tone="warning" title="Company not approved yet">
            You can post jobs once the placement office approves your company ({me.data.company.status.toLowerCase()}).
          </Alert>
        ) : (
          <JobForm
            key={loaded.data?.id ?? 'new'}
            job={loaded.data}
            mode={editing ? 'edit' : 'create'}
            lockedCriteria={editing && (loaded.data?.applicationCount ?? 0) > 0}
            onSubmit={onSubmit}
            submitting={submitting}
          />
        )}
      </LoadState>
    </>
  )
}
