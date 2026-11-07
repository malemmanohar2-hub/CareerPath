import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ClipboardCheck, Library, Lock, Plus, Send, Users } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import EmptyState from '../../components/EmptyState'
import Button from '../../components/Button'
import Alert from '../../components/Alert'
import LoadState from '../../components/LoadState'
import TextField from '../../components/TextField'
import TextArea from '../../components/TextArea'
import SelectField from '../../components/SelectField'
import ExamQuestionEditor from '../../components/ExamQuestionEditor'
import QuestionBankPicker from '../../components/QuestionBankPicker'
import ExamTemplatePanel from '../../components/ExamTemplatePanel'
import { ConfirmDialog } from '../../components/Modal'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { useToast } from '../../context/ToastContext'
import { recruiterExamService } from '../../services/examService'
import { jobService } from '../../services/jobService'
import { parseApiError } from '../../services/api'
import { LIMITS, NEGATIVE_MARKING, plural } from '../../utils/recruiterExams'
import { blankForm, cloneQuestion, formFromExam, mapServerErrors, newQuestion, summarise, toPayload, validate } from '../../utils/examBuilder'
import { DEFAULT_INSTRUCTIONS, bankToQuestion, describeTopics, nearestNegativeMarking, questionKey, sampleQuestions } from '../../utils/questionBank'
import { TECH_TOPIC, describeSkillMatch, jobSkills, matchSummary } from '../../utils/skillMatch'

/** A question nobody has touched: no text, no option text, nothing marked correct. */
const isPristine = (q) => !q.prompt.trim() && q.options.every((o) => !o.label.trim() && !o.correct)

/** Reload from scratch when the exam being edited (or the job a new exam is for) changes. */
export default function ExamBuilder() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const jobId = params.get('jobId')
  return <Builder key={id || `new-${jobId || ''}`} id={id} jobId={jobId} />
}

function Builder({ id, jobId }) {
  const toast = useToast()
  const navigate = useNavigate()
  useDocumentTitle(id ? 'Edit exam' : 'Create exam')
  const loaded = useAsync(() => (id ? recruiterExamService.get(id) : Promise.resolve(null)))
  const job = useAsync(() => (!id && jobId ? jobService.get(jobId).catch(() => null) : Promise.resolve(null)))
  const exam = loaded.data

  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState(null)
  const [savedId, setSavedId] = useState(id ? Number(id) : null)
  const [busy, setBusy] = useState(false)
  const [confirmPublish, setConfirmPublish] = useState(false)
  const [focusTick, setFocusTick] = useState(0)
  const root = useRef(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [appliedTemplate, setAppliedTemplate] = useState(null)
  const [pendingTemplate, setPendingTemplate] = useState(null) // { template, bank } waiting for 'Replace the current questions?'
  const [scrollTick, setScrollTick] = useState(0)
  const [matchSkills, setMatchSkills] = useState(true)   // 'Match questions to this job's skills'
  const [matchReport, setMatchReport] = useState(null)   // what the last applied template matched
  // Stable, because Modal re-focuses itself whenever its onClose changes.
  const closePicker = useCallback(() => setPickerOpen(false), [])
  const closePending = useCallback(() => setPendingTemplate(null), [])

  // Fill the form once, when the exam (or the job it is for) has loaded.
  useEffect(() => {
    if (form || loaded.loading || job.loading || loaded.error) return
    if (id && exam) setForm(formFromExam(exam))
    else if (!id && jobId) setForm(blankForm(Number(jobId), job.data?.title))
  }, [form, id, jobId, exam, loaded.loading, loaded.error, job.loading, job.data])

  // After a template fills the questions, take the recruiter to them.
  useEffect(() => {
    if (scrollTick) document.getElementById('exam-questions')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }, [scrollTick])

  // After a failed check, bring the first problem into view.
  useEffect(() => {
    if (!focusTick) return
    const el = root.current?.querySelector('[aria-invalid="true"]') || root.current?.querySelector('[role="alert"]')
    el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    el?.focus?.({ preventScroll: true })
  }, [focusTick])

  const locked = !!exam && exam.status !== 'DRAFT'
  const jobTitle = exam?.jobTitle || job.data?.title || ''
  const skills = useMemo(() => jobSkills(job.data), [job.data])
  const summary = useMemo(() => (form ? summarise(form) : { count: 0, marks: 0, topics: [] }), [form])
  const eligible = Number(exam?.stats?.eligible) || 0
  const filled = useMemo(() => (form ? form.questions.filter((q) => !isPristine(q)) : []), [form])
  const existingPrompts = useMemo(() => new Set(filled.map((q) => questionKey(q.prompt, q.options))), [filled])
  const blank = filled.length === 0
  const showTemplates = !id && !locked && (blank || !!appliedTemplate)

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const setQuestion = (key, patch) => setForm((f) => ({ ...f, questions: f.questions.map((q) => (q.key === key ? { ...q, ...patch } : q)) }))
  const moveQuestion = (index, dir) => setForm((f) => {
    const qs = [...f.questions]
    const [q] = qs.splice(index, 1)
    qs.splice(index + dir, 0, q)
    return { ...f, questions: qs }
  })
  const duplicateQuestion = (index) => setForm((f) => {
    const qs = [...f.questions]
    qs.splice(index + 1, 0, cloneQuestion(qs[index]))
    return { ...f, questions: qs }
  })
  const deleteQuestion = (key) => setForm((f) => ({ ...f, questions: f.questions.filter((q) => q.key !== key) }))
  const addQuestion = () => setForm((f) => ({ ...f, questions: [...f.questions, newQuestion({ topic: f.questions.at(-1)?.topic || 'General' })] }))

  // Untouched blank questions are dropped when real ones arrive from the bank.
  const addFromBank = (picked) => {
    setForm((f) => ({ ...f, questions: [...f.questions.filter((q) => !isPristine(q)), ...picked.map(bankToQuestion)] }))
    setPickerOpen(false)
    toast.success(`Added ${plural(picked.length, 'question')} from the bank.`)
  }

  const applyTemplate = (template, bank) => {
    const useSkills = matchSkills ? skills : []
    const { questions, shortfalls } = sampleQuestions(bank, template.composition, Math.random, { skills: useSkills })
    if (questions.length === 0) { toast.error('The question bank has no questions for this template yet.'); return }
    // The title, job, instructions you wrote and the opening and closing times stay as they are.
    setForm((f) => ({
      ...f,
      durationMinutes: template.durationMinutes,
      passPercent: template.passPercent,
      negativeMarking: nearestNegativeMarking(template.negativeMarking),
      instructions: f.instructions.trim() ? f.instructions : DEFAULT_INSTRUCTIONS,
      questions: questions.map(bankToQuestion),
    }))
    setErrors({})
    setAppliedTemplate(template.id)
    if (!useSkills.length) setMatchReport(null)
    else if (!template.composition.some((c) => c.topic === TECH_TOPIC && Number(c.count) > 0)) setMatchReport({ noTechnical: true })
    else setMatchReport({ text: matchSummary(describeSkillMatch(questions, useSkills)) })
    setScrollTick((n) => n + 1)
    const short = shortfalls.length ? ` The bank had fewer than the template asks for in ${shortfalls.map((x) => x.topic).join(', ')}.` : ''
    toast.success(`Added ${questions.length} questions: ${describeTopics(questions)}.${short}`)
  }
  const chooseTemplate = (template, bank) => (blank ? applyTemplate(template, bank) : setPendingTemplate({ template, bank }))

  const persist = async (publish) => {
    setBusy(true)
    setServerError(null)
    try {
      const body = toPayload(form)
      let saved = savedId ? await recruiterExamService.update(savedId, body) : await recruiterExamService.create(body)
      setSavedId(saved.id)
      if (publish) {
        saved = await recruiterExamService.publish(saved.id)
        const n = Number(saved?.stats?.assigned) || 0
        toast.success(n > 0 ? `Published. ${plural(n, 'candidate')} will be asked to appear.` : 'Published. Candidates you shortlist from now on get it automatically.')
        navigate(`/recruiter/exams/${saved.id}`)
      } else {
        toast.success('Draft saved.')
        if (!id) navigate(`/recruiter/exams/${saved.id}/edit`, { replace: true })
      }
    } catch (err) {
      const pe = parseApiError(err)
      const mapped = mapServerErrors(form, pe.fieldErrors)
      setErrors(mapped.errors)
      setServerError(mapped.rest.length ? mapped.rest.join(' ') : pe.message)
      setFocusTick((t) => t + 1)
    } finally {
      setBusy(false)
      setConfirmPublish(false)
    }
  }

  const submit = (publish) => {
    const v = validate(form, { publish })
    setErrors(v.errors)
    setServerError(null)
    if (!v.ok) { setFocusTick((t) => t + 1); return }
    if (publish) setConfirmPublish(true)
    else persist(false)
  }

  const back = (
    <Link to="/recruiter/exams" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-navy-800">
      <ArrowLeft className="h-4 w-4" aria-hidden /> Back to exams
    </Link>
  )

  if (!id && !jobId) {
    return (
      <>
        {back}
        <EmptyState icon={ClipboardCheck} title="Choose a job first" description="An exam belongs to one job. Pick the job from the exams page and we will bring you back here."
          action={<Link to="/recruiter/exams" className="btn btn-primary">Go to online exams</Link>} />
      </>
    )
  }

  const qErrors = errors.questions || {}
  const passMarks = Math.round((summary.marks * (Number(form?.passPercent) || 0)) / 100 * 10) / 10

  return (
    <>
      {back}
      <PageHeader title={id ? (locked ? 'Exam questions' : 'Edit exam') : 'Create exam'}
        subtitle={jobTitle ? `For the job "${jobTitle}". Everyone you shortlist for it is asked to take this exam.` : 'Everyone you shortlist for the job is asked to take this exam.'} />

      <LoadState loading={loaded.loading || job.loading || (!form && !loaded.error)} error={loaded.error} onRetry={loaded.reload}>
        {form && (
          <div ref={root}>
            {locked && (
              <Alert tone="info" title="This exam can no longer be edited" className="mb-4">
                Once an exam is published its questions are frozen so every candidate gets the same paper.
                {' '}<Link to={`/recruiter/exams/${exam.id}`} className="font-semibold underline">See the results</Link>
              </Alert>
            )}
            {serverError && <Alert tone="error" className="mb-4">{serverError}</Alert>}
            {errors.general && <Alert tone="error" className="mb-4">{errors.general}</Alert>}

            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
              <div className="space-y-6">
                {showTemplates && <ExamTemplatePanel appliedId={appliedTemplate} disabled={busy} onApply={chooseTemplate}
                  skills={skills} matchEnabled={matchSkills} onMatchChange={(v) => { setMatchSkills(v); setMatchReport(null) }} matchReport={matchReport} />}
                <fieldset disabled={locked || busy} className="card space-y-4 p-5">
                  <legend className="sr-only">Exam settings</legend>
                  <h2 className="text-base font-semibold">Settings</h2>
                  <TextField label="Exam title" value={form.title} maxLength={LIMITS.title} error={errors.title} onChange={(e) => set({ title: e.target.value })} />
                  <TextArea label="Instructions for candidates" rows={4} value={form.instructions} maxLength={LIMITS.instructions} error={errors.instructions}
                    hint="Shown before they start: rules, what to bring, anything specific to your company." onChange={(e) => set({ instructions: e.target.value })} />
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <TextField label="Duration (minutes)" type="number" inputMode="numeric" min={LIMITS.duration[0]} max={LIMITS.duration[1]} value={form.durationMinutes}
                      error={errors.durationMinutes} onChange={(e) => set({ durationMinutes: e.target.value })} />
                    <TextField label="Pass mark (%)" type="number" inputMode="numeric" min={LIMITS.pass[0]} max={LIMITS.pass[1]} value={form.passPercent}
                      error={errors.passPercent} onChange={(e) => set({ passPercent: e.target.value })} />
                    <SelectField label="A wrong answer costs" value={form.negativeMarking} error={errors.negativeMarking} options={NEGATIVE_MARKING}
                      onChange={(e) => set({ negativeMarking: e.target.value })} />
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <TextField label="Opens" type="datetime-local" value={form.opensAt} error={errors.opensAt} onChange={(e) => set({ opensAt: e.target.value })} />
                    <TextField label="Closes" type="datetime-local" value={form.closesAt} error={errors.closesAt}
                      hint="Candidates must start before this time. Anyone who has not started by then is marked absent." onChange={(e) => set({ closesAt: e.target.value })} />
                  </div>
                  <label className="flex items-start gap-2.5 text-sm text-slate-700">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300" checked={form.shuffle} onChange={(e) => set({ shuffle: e.target.checked })} />
                    <span><span className="font-medium">Shuffle questions and options</span><span className="block text-xs text-slate-500">Each candidate sees them in a different order.</span></span>
                  </label>
                </fieldset>

                <section aria-label="Questions" id="exam-questions" className="scroll-mt-20 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold">Questions <span className="text-sm font-normal text-slate-500">({summary.count})</span></h2>
                  </div>
                  {form.questions.length === 0 && (
                    <EmptyState icon={ClipboardCheck} title="No questions yet" description="Add the first question. You can save a draft with no questions, but you need at least one to publish."
                      action={!locked && (
                        <div className="flex flex-wrap justify-center gap-2">
                          <Button onClick={addQuestion}><Plus className="h-4 w-4" aria-hidden /> Add a question</Button>
                          <Button variant="secondary" onClick={() => setPickerOpen(true)}><Library className="h-4 w-4" aria-hidden /> Add from question bank</Button>
                        </div>
                      )} />
                  )}
                  {form.questions.map((q, i) => (
                    <ExamQuestionEditor key={q.key} q={q} index={i} total={form.questions.length} errors={qErrors[q.key]} disabled={locked || busy}
                      onChange={(patch) => setQuestion(q.key, patch)} onMove={(dir) => moveQuestion(i, dir)}
                      onDuplicate={() => duplicateQuestion(i)} onDelete={() => deleteQuestion(q.key)} />
                  ))}
                  {!locked && form.questions.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {form.questions.length < LIMITS.questions && <Button variant="secondary" onClick={addQuestion} disabled={busy}><Plus className="h-4 w-4" aria-hidden /> Add a question</Button>}
                      <Button variant="secondary" onClick={() => setPickerOpen(true)} disabled={busy}><Library className="h-4 w-4" aria-hidden /> Add from question bank</Button>
                    </div>
                  )}
                </section>
              </div>

              <aside aria-label="Exam summary" className="space-y-4 lg:sticky lg:top-20">
                <div className="card p-5">
                  <h2 className="text-base font-semibold">Summary</h2>
                  <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                    <div><dt className="text-slate-500">Questions</dt><dd className="text-2xl font-extrabold text-navy-900" data-testid="summary-count">{summary.count}</dd></div>
                    <div><dt className="text-slate-500">Total marks</dt><dd className="text-2xl font-extrabold text-navy-900" data-testid="summary-marks">{summary.marks}</dd></div>
                  </dl>
                  {summary.marks > 0 && <p className="mt-2 text-xs text-slate-500">{passMarks} marks needed to pass ({Number(form.passPercent) || 0}%).</p>}
                  {summary.topics.length > 0 && (
                    <ul className="mt-4 space-y-2" aria-label="Marks by topic">
                      {summary.topics.map((t) => (
                        <li key={t.topic}>
                          <div className="flex justify-between text-xs"><span className="font-medium text-slate-700">{t.topic}</span><span className="text-slate-500">{t.marks} marks</span></div>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-sky-500" style={{ width: `${summary.marks ? Math.round((t.marks / summary.marks) * 100) : 0}%` }} /></div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="card p-5">
                  <p className="flex items-start gap-2 text-sm text-slate-600">
                    <Users className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                    <span>{id && exam && !locked
                      ? (eligible > 0 ? `${plural(eligible, 'shortlisted candidate')} will get this exam when you publish.` : 'No one is shortlisted yet. Anyone you shortlist later gets the exam automatically.')
                      : locked ? `${plural(Number(exam?.stats?.assigned) || 0, 'candidate')} assigned.`
                        : 'Shortlisted candidates for this job get the exam when you publish, and so does anyone you shortlist afterwards.'}</span>
                  </p>
                  {locked ? (
                    <Link to={`/recruiter/exams/${exam.id}`} className="btn btn-primary mt-4 w-full"><Lock className="h-4 w-4" aria-hidden /> See results</Link>
                  ) : (
                    <div className="mt-4 flex flex-col gap-2">
                      <Button variant="secondary" loading={busy} onClick={() => submit(false)}>Save draft</Button>
                      <Button disabled={busy} onClick={() => submit(true)}><Send className="h-4 w-4" aria-hidden /> Save &amp; publish</Button>
                    </div>
                  )}
                </div>
              </aside>
            </div>
          </div>
        )}
      </LoadState>

      <QuestionBankPicker open={pickerOpen} existing={existingPrompts} remaining={LIMITS.questions - filled.length} onAdd={addFromBank} onClose={closePicker} />

      <ConfirmDialog open={!!pendingTemplate} danger title="Replace the current questions?" confirmLabel="Replace questions"
        message={`The ${pendingTemplate?.template?.name || 'template'} template replaces the ${plural(filled.length, 'question')} you have now, along with the duration, pass mark and wrong-answer marking. Your title, instructions and times are kept.`}
        onConfirm={() => { const { template, bank } = pendingTemplate; setPendingTemplate(null); applyTemplate(template, bank) }} onClose={closePending} />

      <ConfirmDialog open={confirmPublish} loading={busy} title="Publish this exam?" confirmLabel="Save & publish"
        message={eligible > 0
          ? `It will be sent to ${plural(eligible, 'shortlisted candidate')} by email, and their applications move to the Assessment stage. Questions can no longer be changed afterwards.`
          : 'It goes live as soon as it opens. Anyone you shortlist for this job gets it automatically by email. Questions can no longer be changed afterwards.'}
        onConfirm={() => persist(true)} onClose={() => setConfirmPublish(false)} />
    </>
  )
}
