import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Award, Briefcase, CalendarPlus, Download, Eye, FileText, FolderGit2, Github, Handshake, Linkedin, Mail, GraduationCap, StickyNote } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import LoadState from '../../components/LoadState'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import Avatar from '../../components/Avatar'
import Scorecard from '../../components/Scorecard'
import StatusModal from '../../components/StatusModal'
import InterviewFormModal from '../../components/InterviewFormModal'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { reviewService } from '../../services/reviewService'
import { parseApiError } from '../../services/api'
import { APPLICATION_STATUS, lookup } from '../../utils/status'
import { formatBytes, formatDate, formatMonth, saveBlob } from '../../utils/files'
import { linkLabel, safeHref } from '../../utils/urls'

const SCHEDULABLE = ['SHORTLISTED', 'ASSESSMENT', 'TECHNICAL_INTERVIEW', 'HR_INTERVIEW']
const MATCH_STYLE = {
  REQUIRED: 'bg-emerald-100 text-emerald-800',
  PREFERRED: 'bg-sky-100 text-sky-800',
  OTHER: 'bg-slate-100 text-slate-700',
}

function Section({ icon: Icon, title, count, children }) {
  return (
    <section className="card p-5" aria-label={title}>
      <h2 className="mb-3 flex items-center gap-2 text-base font-semibold"><Icon className="h-4 w-4 text-slate-400" aria-hidden="true" />{title}{count != null && <span className="text-sm font-normal text-slate-400">({count})</span>}</h2>
      {children}
    </section>
  )
}

function ExternalLink({ href, icon: Icon, children }) {
  const safe = safeHref(href)
  if (!safe) return null
  return <a href={safe} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sky-600 hover:underline"><Icon className="h-3.5 w-3.5" aria-hidden="true" />{children}</a>
}

function range(start, end) {
  if (!start && !end) return ''
  return `${start ? formatMonth(start) : ''} – ${end ? formatMonth(end) : 'present'}`
}

function Review({ id }) {
  const toast = useToast()
  const { data: r, loading, error, reload, setData } = useAsync(() => reviewService.get(id))
  useDocumentTitle(r ? `${r.candidate.name} · review` : 'Candidate review')
  const [moving, setMoving] = useState(false)
  const [scheduling, setScheduling] = useState(false)
  const [notes, setNotes] = useState(null)
  const [savingNotes, setSavingNotes] = useState(false)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [fileError, setFileError] = useState(null)
  const [fileBusy, setFileBusy] = useState(false)

  useEffect(() => { if (r && notes === null) setNotes(r.internalNotes || '') }, [r, notes])
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl) }, [previewUrl])

  const applyScorecard = (scorecard) => setData({ ...r, scorecard })
  const setScore = async (code, score, reason) => applyScorecard(await reviewService.setScore(id, code, score, reason))
  const clearScore = async (code) => {
    try { applyScorecard(await reviewService.clearScore(id, code)); toast.success('Back to the automatic score.') } catch (err) { toast.error(parseApiError(err).message) }
  }

  const saveNotes = async () => {
    setSavingNotes(true)
    try {
      await reviewService.setNotes(id, notes.trim())
      setData({ ...r, internalNotes: notes.trim() || null })
      setNotes(notes.trim())
      toast.success('Notes saved.')
    } catch (err) {
      toast.error(parseApiError(err).message)
    } finally {
      setSavingNotes(false)
    }
  }

  const preview = async () => {
    setFileBusy(true)
    setFileError(null)
    try {
      const blob = await reviewService.resumeBlob(id, true)
      setPreviewUrl(URL.createObjectURL(new Blob([blob], { type: 'application/pdf' })))
    } catch (err) {
      setFileError(parseApiError(err).message)
    } finally {
      setFileBusy(false)
    }
  }
  const download = async () => {
    setFileBusy(true)
    setFileError(null)
    try { saveBlob(await reviewService.resumeBlob(id, false), r.resume.filename) } catch (err) { setFileError(parseApiError(err).message) } finally { setFileBusy(false) }
  }

  return (
    <LoadState loading={loading} error={error} onRetry={reload}>
      {r && (() => {
        const st = lookup(APPLICATION_STATUS, r.status)
        const c = r.candidate
        const notesDirty = (notes ?? '') !== (r.internalNotes || '')
        const row = { applicationId: r.applicationId, studentName: c.name, jobTitle: r.jobTitle, status: r.status, allowedActions: r.allowedActions }
        return (
          <>
            <Link to="/recruiter/applications" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-navy-900"><ArrowLeft className="h-4 w-4" aria-hidden="true" />All applications</Link>
            <PageHeader title={c.name} subtitle={`Applied for ${r.jobTitle} on ${formatDate(r.appliedAt)}`}
              actions={(
                <>
                  {r.allowedActions.length > 0 && <Button variant="secondary" onClick={() => setMoving(true)}>Update status</Button>}
                  {SCHEDULABLE.includes(r.status) && <Button onClick={() => setScheduling(true)}><CalendarPlus className="h-4 w-4" aria-hidden="true" />Schedule interview</Button>}
                  {r.status === 'SELECTED' && <Link to={`/recruiter/offers?application=${r.applicationId}`} className="btn btn-primary"><Handshake className="h-4 w-4" aria-hidden="true" />Make an offer</Link>}
                </>
              )} />
            <div className="mb-5 flex flex-wrap items-center gap-2"><Badge tone={st.tone}>{st.label}</Badge>{c.placementStatus === 'PLACED' && <Badge tone="success">Already placed</Badge>}</div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <div className="space-y-5 lg:col-span-2">
                <Scorecard scorecard={r.scorecard} onSetScore={setScore} onClearScore={clearScore} />

                <Section icon={GraduationCap} title="Skills" count={r.skills.length}>
                  {r.missingRequired.length > 0 && (
                    <Alert tone="warning" className="mb-3">Missing required {r.missingRequired.length === 1 ? 'skill' : 'skills'}: <strong>{r.missingRequired.join(', ')}</strong>. They had them when applying, so their profile has changed since.</Alert>
                  )}
                  {r.skills.length === 0 ? <p className="text-sm text-slate-500">No skills listed.</p> : (
                    <ul className="flex flex-wrap gap-2">
                      {r.skills.map((s) => (
                        <li key={s.name} className={`rounded-full px-3 py-1 text-xs font-medium ${MATCH_STYLE[s.match]}`}>
                          {s.name}{s.match !== 'OTHER' && <span className="ml-1 opacity-70">· {s.match === 'REQUIRED' ? 'required' : 'preferred'}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {r.missingPreferred.length > 0 && <p className="mt-3 text-xs text-slate-500">Preferred but not listed: {r.missingPreferred.join(', ')}</p>}
                </Section>

                <Section icon={FolderGit2} title="Projects" count={r.projects.length}>
                  {r.projects.length === 0 ? <p className="text-sm text-slate-500">No projects listed.</p> : (
                    <ul className="space-y-4">
                      {r.projects.map((p, i) => (
                        <li key={`${p.title}-${i}`}>
                          <p className="font-medium text-navy-900">{p.title}</p>
                          <p className="text-xs text-slate-500">{p.techStack}</p>
                          <p className="mt-1 text-sm text-slate-600">{p.description}</p>
                          {p.contribution && <p className="mt-1 text-sm text-slate-600"><strong>Their part:</strong> {p.contribution}</p>}
                          <p className="mt-1 flex gap-3 text-xs"><ExternalLink href={p.githubUrl} icon={Github}>Code</ExternalLink><ExternalLink href={p.liveUrl} icon={Eye}>Live</ExternalLink></p>
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <Section icon={Briefcase} title="Internships and experience" count={r.internships.length}>
                  {r.internships.length === 0 ? <p className="text-sm text-slate-500">None listed.</p> : (
                    <ul className="space-y-3">
                      {r.internships.map((i, n) => (
                        <li key={`${i.companyName}-${n}`}>
                          <p className="font-medium text-navy-900">{i.roleTitle} <span className="font-normal text-slate-500">at {i.companyName}</span></p>
                          <p className="text-xs text-slate-500">{range(i.startDate, i.endDate)}{i.workExperience ? ' · work experience' : ''}</p>
                          {i.description && <p className="mt-1 text-sm text-slate-600">{i.description}</p>}
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <Section icon={Award} title="Certifications" count={r.certifications.length}>
                  {r.certifications.length === 0 ? <p className="text-sm text-slate-500">None listed.</p> : (
                    <ul className="space-y-2 text-sm">
                      {r.certifications.map((x, n) => (
                        <li key={`${x.name}-${n}`}><span className="font-medium text-navy-900">{x.name}</span> <span className="text-slate-500">· {x.issuer}{x.issueDate ? ` · ${formatMonth(x.issueDate)}` : ''}</span> <ExternalLink href={x.credentialUrl} icon={Eye}>View</ExternalLink></li>
                      ))}
                    </ul>
                  )}
                </Section>
              </div>

              <div className="space-y-5">
                <section className="card p-5" aria-label="Candidate">
                  <div className="flex items-center gap-3"><Avatar name={c.name} size="lg" rounded="full" /><div><p className="font-semibold text-navy-900">{c.name}</p><p className="text-xs text-slate-500">{c.collegeName}</p></div></div>
                  <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3 text-sm">
                    <div><dt className="text-xs text-slate-500">Department</dt><dd className="font-medium">{c.department}</dd></div>
                    <div><dt className="text-xs text-slate-500">Graduation</dt><dd className="font-medium">{c.graduationYear ?? '-'}</dd></div>
                    <div><dt className="text-xs text-slate-500">CGPA</dt><dd className="font-medium">{c.cgpa ?? '-'}</dd></div>
                    <div><dt className="text-xs text-slate-500">Backlogs</dt><dd className="font-medium">{c.activeBacklogs} active · {c.backlogHistory} past</dd></div>
                  </dl>
                  {c.summary && <p className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-600">{c.summary}</p>}
                  <div className="mt-4 flex flex-col gap-1.5 border-t border-slate-100 pt-3 text-sm">
                    <span className="inline-flex items-center gap-1.5 text-slate-600"><Mail className="h-3.5 w-3.5" aria-hidden="true" />{c.email}</span>
                    <ExternalLink href={c.githubUrl} icon={Github}>{linkLabel(c.githubUrl)}</ExternalLink>
                    <ExternalLink href={c.linkedinUrl} icon={Linkedin}>{linkLabel(c.linkedinUrl)}</ExternalLink>
                  </div>
                </section>

                <section className="card p-5" aria-label="Resume">
                  <h2 className="mb-1 flex items-center gap-2 text-base font-semibold"><FileText className="h-4 w-4 text-slate-400" aria-hidden="true" />Resume</h2>
                  <p className="text-xs text-slate-500">Version {r.resume.versionNo} · {r.resume.filename} · {formatBytes(r.resume.sizeBytes)}. This is the version they applied with. Opening it is logged.</p>
                  <div className="mt-3 flex gap-2">
                    <Button variant="secondary" className="!px-3 !py-1.5" onClick={preview} disabled={fileBusy}><Eye className="h-4 w-4" aria-hidden="true" />Preview</Button>
                    <Button variant="secondary" className="!px-3 !py-1.5" onClick={download} disabled={fileBusy}><Download className="h-4 w-4" aria-hidden="true" />Download</Button>
                  </div>
                  {fileError && <p role="alert" className="field-error mt-2">{fileError}</p>}
                  {previewUrl && <iframe title="Resume preview" src={previewUrl} className="mt-3 h-[60vh] w-full rounded-xl border border-slate-200" />}
                </section>

                <section className="card p-5" aria-label="Internal notes">
                  <h2 className="mb-1 flex items-center gap-2 text-base font-semibold"><StickyNote className="h-4 w-4 text-slate-400" aria-hidden="true" />Internal notes</h2>
                  <p className="text-xs text-slate-500">Only recruiters of your company see these. The student never does.</p>
                  <label htmlFor="notes" className="sr-only">Internal notes</label>
                  <textarea id="notes" rows={5} maxLength={2000} className="field-input mt-3 resize-y" value={notes ?? ''} onChange={(e) => setNotes(e.target.value)} placeholder="Impressions, questions to ask, referrals..." />
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-xs text-slate-400">{(notes ?? '').length}/2000</span>
                    <Button className="!px-3 !py-1.5" onClick={saveNotes} disabled={!notesDirty} loading={savingNotes}>Save notes</Button>
                  </div>
                </section>

                <section className="card p-5" aria-label="History">
                  <h2 className="mb-3 text-base font-semibold">History</h2>
                  <ol className="space-y-3 border-l border-slate-200 pl-4 text-sm">
                    {[...r.history].reverse().map((h, i) => (
                      <li key={i} className="relative">
                        <span className="absolute -left-[1.3rem] top-1.5 h-2 w-2 rounded-full bg-sky-500" aria-hidden="true" />
                        <p className="font-medium text-navy-900">{h.fromStatus ? `${lookup(APPLICATION_STATUS, h.fromStatus).label} → ` : ''}{lookup(APPLICATION_STATUS, h.toStatus).label}</p>
                        <p className="text-xs text-slate-500">{formatDate(h.changedAt)} · by {h.changedByRole.toLowerCase()}</p>
                        {h.remarks && <p className="mt-0.5 text-xs text-slate-600">{h.remarks}</p>}
                      </li>
                    ))}
                  </ol>
                </section>
              </div>
            </div>

            {moving && <StatusModal row={row} onClose={() => setMoving(false)} onSaved={reload} />}
            <InterviewFormModal open={scheduling} application={row} onClose={() => setScheduling(false)} onSaved={reload} />
          </>
        )
      })()}
    </LoadState>
  )
}

export default function CandidateReview() {
  const { id } = useParams()
  return <Review key={id} id={id} />
}
