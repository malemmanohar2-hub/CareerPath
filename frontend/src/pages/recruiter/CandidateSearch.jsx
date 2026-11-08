import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Github, Linkedin, RotateCcw, Send, ShieldCheck, UserSearch } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Modal from '../../components/Modal'
import Alert from '../../components/Alert'
import Avatar from '../../components/Avatar'
import Button from '../../components/Button'
import EmptyState from '../../components/EmptyState'
import SelectField from '../../components/SelectField'
import TagInput from '../../components/TagInput'
import TextArea from '../../components/TextArea'
import TextField from '../../components/TextField'
import { CardSkeleton } from '../../components/Skeleton'
import useAsync from '../../hooks/useAsync'
import useDebounce from '../../hooks/useDebounce'
import usePagedQuery from '../../hooks/usePagedQuery'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { candidateService } from '../../services/phase9Service'
import { jobService } from '../../services/jobService'
import { parseApiError } from '../../services/api'
import { applyFieldErrors, NO_HTML } from '../../utils/forms'
import { formatMonth } from '../../utils/files'
import { linkLabel, safeHref } from '../../utils/urls'

const PAGE_SIZE = 12
const MAX_SKILLS = 10
const MAX_MESSAGE = 500
const EMPTY_FILTERS = { name: '', skills: [], department: '', minCgpa: '', graduationYear: '', maxBacklogs: '' }

/** Problems with the number filters, by field. A field with a problem is not sent to the server. */
export function filterErrors(f) {
  const errors = {}
  if (f.minCgpa !== '' && !(Number(f.minCgpa) >= 0 && Number(f.minCgpa) <= 10)) errors.minCgpa = 'Enter a CGPA between 0 and 10'
  if (f.graduationYear !== '' && !(/^\d{4}$/.test(String(f.graduationYear)) && Number(f.graduationYear) >= 2000 && Number(f.graduationYear) <= 2100)) errors.graduationYear = 'Enter a 4-digit year'
  if (f.maxBacklogs !== '' && !(/^\d{1,2}$/.test(String(f.maxBacklogs)))) errors.maxBacklogs = 'Enter a whole number, 0 or more'
  return errors
}

/** The query sent to the API: blank and invalid filters are left out. */
export function toParams(f, page) {
  const errors = filterErrors(f)
  const params = { page, size: PAGE_SIZE }
  if (f.name.trim()) params.q = f.name.trim()
  if (f.skills.length) params.skills = f.skills.join(',')
  if (f.department.trim()) params.department = f.department.trim()
  if (f.minCgpa !== '' && !errors.minCgpa) params.minCgpa = Number(f.minCgpa)
  if (f.graduationYear !== '' && !errors.graduationYear) params.graduationYear = Number(f.graduationYear)
  if (f.maxBacklogs !== '' && !errors.maxBacklogs) params.maxBacklogs = Number(f.maxBacklogs)
  return params
}

function SkillChips({ skills, limit }) {
  if (!skills?.length) return <p className="text-xs text-slate-500">No skills listed</p>
  const shown = limit ? skills.slice(0, limit) : skills
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Skills">
      {shown.map((s) => <li key={s} className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-sky-800">{s}</li>)}
      {shown.length < skills.length && <li className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">+{skills.length - shown.length} more</li>}
    </ul>
  )
}

function CandidateCard({ c, onView, onInvite }) {
  return (
    <article className="card flex w-full flex-col p-5" aria-label={c.name}>
      <div className="flex items-start gap-3">
        <Avatar name={c.name} size="md" rounded="full" />
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-navy-900">{c.name}</h3>
          <p className="text-xs text-slate-500">{c.department}{c.graduationYear ? ` · Class of ${c.graduationYear}` : ''}</p>
        </div>
      </div>
      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <div className="flex gap-1.5"><dt className="text-slate-500">CGPA</dt><dd className="font-medium">{c.cgpa ?? '-'}</dd></div>
        <div className="flex gap-1.5"><dt className="text-slate-500">Active backlogs</dt><dd className="font-medium">{c.activeBacklogs ?? 0}</dd></div>
        <div className="flex gap-1.5"><dt className="text-slate-500">Projects</dt><dd className="font-medium">{c.projects ?? 0}</dd></div>
      </dl>
      <div className="mt-3"><SkillChips skills={c.skills} limit={8} /></div>
      {c.summary && <p className="mt-3 text-sm text-slate-600">{c.summary}</p>}
      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => onView(c)} aria-label={`View profile of ${c.name}`}>View profile</Button>
        <Button className="!px-3 !py-1.5" onClick={() => onInvite(c)} aria-label={`Invite ${c.name} to apply`}><Send className="h-4 w-4" aria-hidden="true" />Invite to apply</Button>
      </div>
    </article>
  )
}

function ExternalLink({ href, icon: Icon }) {
  const safe = safeHref(href)
  if (!safe) return null
  return <a href={safe} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sky-600 hover:underline"><Icon className="h-3.5 w-3.5" aria-hidden="true" />{linkLabel(safe)}</a>
}

const range = (start, end) => `${start ? formatMonth(start) : ''} – ${end ? formatMonth(end) : 'present'}`

/** The candidate profile dialog. Also used by the best-fit page, so a company sees the same profile everywhere. */
export function ProfileModal({ candidate, onClose, onInvite }) {
  const { data: p, loading, error, reload } = useAsync(() => candidateService.detail(candidate.profileId))
  return (
    <Modal open onClose={onClose} title={`Profile · ${candidate.name}`}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Button onClick={() => onInvite(candidate)} disabled={!p}><Send className="h-4 w-4" aria-hidden="true" />Invite to apply</Button>
        </>
      )}>
      <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
        {loading && <p role="status">Loading profile...</p>}
        {error && (
          <Alert tone="error">
            <p>{error}</p>
            <Button variant="secondary" className="mt-2 !py-1.5" onClick={reload}>Try again</Button>
          </Alert>
        )}
        {p && (
          <>
            <div>
              <p className="text-sm text-slate-600">{p.collegeName} · {p.department}{p.graduationYear ? ` · Class of ${p.graduationYear}` : ''}</p>
              <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                <div className="flex gap-1.5"><dt className="text-slate-500">CGPA</dt><dd className="font-medium">{p.cgpa ?? '-'}</dd></div>
                <div className="flex gap-1.5"><dt className="text-slate-500">Active backlogs</dt><dd className="font-medium">{p.activeBacklogs ?? 0}</dd></div>
              </dl>
              {p.summary && <p className="mt-3 text-sm text-slate-600">{p.summary}</p>}
              {(safeHref(p.githubUrl) || safeHref(p.linkedinUrl)) && (
                <p className="mt-3 flex flex-wrap gap-4 text-sm"><ExternalLink href={p.githubUrl} icon={Github} /><ExternalLink href={p.linkedinUrl} icon={Linkedin} /></p>
              )}
            </div>
            <section aria-label="Skills"><h3 className="mb-1.5 text-sm font-semibold text-navy-900">Skills</h3><SkillChips skills={p.skills} /></section>
            <section aria-label="Projects">
              <h3 className="mb-1.5 text-sm font-semibold text-navy-900">Projects ({p.projects?.length || 0})</h3>
              {p.projects?.length ? (
                <ul className="space-y-3">
                  {p.projects.map((x, i) => (
                    <li key={`${x.title}-${i}`}><p className="font-medium text-navy-900">{x.title}</p>{x.techStack && <p className="text-xs text-slate-500">{x.techStack}</p>}{x.description && <p className="mt-0.5 text-sm text-slate-600">{x.description}</p>}</li>
                  ))}
                </ul>
              ) : <p className="text-slate-500">None listed.</p>}
            </section>
            <section aria-label="Internships">
              <h3 className="mb-1.5 text-sm font-semibold text-navy-900">Internships ({p.internships?.length || 0})</h3>
              {p.internships?.length ? (
                <ul className="space-y-2">
                  {p.internships.map((x, i) => (
                    <li key={`${x.companyName}-${i}`}><p className="font-medium text-navy-900">{x.roleTitle} <span className="font-normal text-slate-500">at {x.companyName}</span></p><p className="text-xs text-slate-500">{range(x.startDate, x.endDate)}</p></li>
                  ))}
                </ul>
              ) : <p className="text-slate-500">None listed.</p>}
            </section>
            <section aria-label="Certifications">
              <h3 className="mb-1.5 text-sm font-semibold text-navy-900">Certifications ({p.certifications?.length || 0})</h3>
              {p.certifications?.length ? <ul className="list-disc space-y-1 pl-5">{p.certifications.map((x, i) => <li key={`${x}-${i}`}>{x}</li>)}</ul> : <p className="text-slate-500">None listed.</p>}
            </section>
          </>
        )}
      </div>
    </Modal>
  )
}

function InviteModal({ candidate, onClose, onSent }) {
  const toast = useToast()
  const jobs = useAsync(() => jobService.list({ status: 'PUBLISHED', size: 100 }))
  const { register, handleSubmit, setError, watch, formState: { errors } } = useForm({ defaultValues: { jobId: '', message: '' } })
  const [busy, setBusy] = useState(false)
  const [serverError, setServerError] = useState(null)
  const published = jobs.data?.items || []
  const length = (watch('message') || '').length

  const submit = handleSubmit(async (v) => {
    setBusy(true)
    setServerError(null)
    const message = v.message.trim()
    try {
      await candidateService.invite(candidate.profileId, { jobId: Number(v.jobId), ...(message ? { message } : {}) })
      toast.success(`Invitation sent to ${candidate.name}.`)
      onSent?.()
      onClose()
    } catch (e) {
      const err = parseApiError(e)
      if (!applyFieldErrors(setError, err.fieldErrors, ['jobId', 'message'])) setServerError(err.message)
    } finally {
      setBusy(false)
    }
  })

  const canSend = !jobs.loading && !jobs.error && published.length > 0
  return (
    <Modal open onClose={onClose} title={`Invite ${candidate.name} to apply`}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} loading={busy} disabled={busy || !canSend}>Send invitation</Button>
        </>
      )}>
      <form onSubmit={(e) => { e.preventDefault(); submit() }} noValidate className="space-y-3">
        {serverError && <Alert tone="error">{serverError}</Alert>}
        {jobs.loading && <p role="status">Loading your jobs...</p>}
        {jobs.error && <Alert tone="error">{jobs.error}</Alert>}
        {!jobs.loading && !jobs.error && published.length === 0 && (
          <Alert tone="info">You have no published jobs. Publish a job first, then invite candidates to apply.</Alert>
        )}
        {canSend && (
          <>
            <SelectField label="Job" placeholder="Choose a published job" error={errors.jobId?.message}
              options={published.map((j) => ({ value: String(j.id), label: j.title }))}
              {...register('jobId', { required: 'Choose the job to invite them to' })} />
            <TextArea label="Message (optional)" rows={4} error={errors.message?.message}
              hint={`${length}/${MAX_MESSAGE} · The student receives this with the invitation. No < or > please.`}
              {...register('message', { maxLength: { value: MAX_MESSAGE, message: `At most ${MAX_MESSAGE} characters` }, pattern: NO_HTML })} />
          </>
        )}
      </form>
    </Modal>
  )
}

export default function CandidateSearch() {
  useDocumentTitle('Candidate search')
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [page, setPage] = useState(0)
  const debounced = useDebounce(filters, 300)
  const params = toParams(debounced, page)
  const { data, loading, error } = usePagedQuery(candidateService.search, params)
  const [viewing, setViewing] = useState(null)
  const [inviting, setInviting] = useState(null)
  const errors = filterErrors(filters)
  const dirty = JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS)

  useEffect(() => { setPage(0) }, [debounced])
  const update = (patch) => setFilters((f) => ({ ...f, ...patch }))
  const items = data?.items || []

  return (
    <>
      <PageHeader title="Candidate search" subtitle="Find students whose skills fit your roles and invite them to apply." />
      <Alert tone="info" title="Privacy first" className="mb-5">
        <span className="inline-flex items-start gap-1.5"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Only verified students who allow it are shown. Contact details are never shown here: invite a student and they decide whether to apply. Students can switch off being found at any time.</span></span>
      </Alert>

      <form role="search" aria-label="Candidate filters" className="card mb-5 p-5" onSubmit={(e) => e.preventDefault()}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <TextField label="Name" type="search" maxLength={100} placeholder="Search by name" value={filters.name} onChange={(e) => update({ name: e.target.value })} />
          <TextField label="Department" maxLength={100} value={filters.department} onChange={(e) => update({ department: e.target.value })} />
          <TextField label="Min CGPA" type="number" inputMode="decimal" step="0.1" min="0" max="10" value={filters.minCgpa} error={errors.minCgpa}
            onChange={(e) => update({ minCgpa: e.target.value })} />
          <TextField label="Graduation year" type="number" inputMode="numeric" min="2000" max="2100" value={filters.graduationYear} error={errors.graduationYear}
            onChange={(e) => update({ graduationYear: e.target.value })} />
          <TextField label="Max active backlogs" type="number" inputMode="numeric" min="0" value={filters.maxBacklogs} error={errors.maxBacklogs}
            onChange={(e) => update({ maxBacklogs: e.target.value })} />
          <div className="sm:col-span-2 lg:col-span-3">
            <TagInput label="Skills" value={filters.skills} onChange={(skills) => update({ skills })} max={MAX_SKILLS}
              placeholder="Type a skill and press Enter" hint={`Students must have all of the skills you add (up to ${MAX_SKILLS}).`} />
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <Button type="button" variant="ghost" onClick={() => { setFilters(EMPTY_FILTERS); setPage(0) }} disabled={!dirty}><RotateCcw className="h-4 w-4" aria-hidden="true" />Reset</Button>
        </div>
      </form>

      {error ? (
        <Alert tone="error" title="Candidate search is not available">{error}</Alert>
      ) : loading && !data ? (
        <div role="status" aria-label="Searching" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"><CardSkeleton lines={4} /><CardSkeleton lines={4} /><CardSkeleton lines={4} /></div>
      ) : items.length === 0 ? (
        <EmptyState icon={UserSearch} title="No candidates match" description="Try fewer skills, a lower CGPA or a wider graduation year. Students who switched off visibility never appear." />
      ) : (
        <div aria-busy={loading || undefined}>
          <p className="mb-3 text-sm text-slate-500" role="status">{data.totalElements} {data.totalElements === 1 ? 'candidate' : 'candidates'} found</p>
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {items.map((c) => <li key={c.profileId} className="flex"><CandidateCard c={c} onView={setViewing} onInvite={setInviting} /></li>)}
          </ul>
          {data.totalPages > 1 && (
            <nav aria-label="Pagination" className="mt-5 flex items-center justify-between text-sm">
              <span className="text-slate-500">Page {data.page + 1} of {data.totalPages}</span>
              <div className="flex gap-2">
                <Button variant="secondary" className="!py-1.5" disabled={data.page === 0} onClick={() => setPage(data.page - 1)}>Previous</Button>
                <Button variant="secondary" className="!py-1.5" disabled={data.page + 1 >= data.totalPages} onClick={() => setPage(data.page + 1)}>Next</Button>
              </div>
            </nav>
          )}
        </div>
      )}

      {viewing && <ProfileModal candidate={viewing} onClose={() => setViewing(null)} onInvite={(c) => { setViewing(null); setInviting(c) }} />}
      {inviting && <InviteModal candidate={inviting} onClose={() => setInviting(null)} />}
    </>
  )
}
