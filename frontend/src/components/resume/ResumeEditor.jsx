import { useEffect, useMemo, useRef, useState } from 'react'
import { Award, Briefcase, FileText, FolderGit2, GraduationCap, Layers, Trophy, User } from 'lucide-react'
import TagInput from '../TagInput'
import TextField from '../TextField'
import ProgressBar from '../ProgressBar'
import ImproveButton from './ImproveButton'
import { AddButton, BulletsEditor, ItemCard, ItemControls, SectionCard, useMoveFocus } from './editorKit'
import { EditorContext, useEditor } from './editorContext'
import {
  LIMITS, SUMMARY_WORDS, addItem, cleanInput, completeness, getIn, moveItem, removeItem, setIn, summaryStatus, urlProblem, wordCount,
} from '../../utils/resumeDraft'

function Field({ label, path, className = '', ...rest }) {
  const { draft, set } = useEditor()
  return <TextField className={className} label={label} value={getIn(draft, path) ?? ''} maxLength={LIMITS.field} onChange={(e) => set(path, e.target.value)} {...rest} />
}

/** A list of object rows (education, projects...) with add / move / remove. `children(item, index)` draws the fields of one row. */
function RowList({ path, noun, addLabel, empty, titleOf, children }) {
  const { draft, add, remove, move } = useEditor()
  const items = getIn(draft, path) || []
  const listId = path.join('.')
  const max = LIMITS[path[path.length - 1]]
  return (
    <>
      {items.length === 0 && <p className="mb-1 text-sm text-slate-500">{empty}</p>}
      {items.length > 0 && (
        <ul className="space-y-3" data-list={listId}>
          {items.map((it, i) => (
            <ItemCard key={it._id} listId={listId} itemKey={it._id} index={i} count={items.length} noun={noun} title={titleOf?.(it)}
              onMove={(d) => move(path, i, d, it._id)} onRemove={() => remove(path, i)}>
              {children(it, i)}
            </ItemCard>
          ))}
        </ul>
      )}
      <AddButton onClick={() => add(path)} disabled={items.length >= max} full={`At most ${max}.`}>{addLabel}</AddButton>
    </>
  )
}

function Personal() {
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Full name" path={['personal', 'fullName']} autoComplete="name" className="sm:col-span-2" />
        <Field label="Headline" path={['personal', 'headline']} placeholder="e.g. Final-year IT student | Java and React" className="sm:col-span-2" />
        <Field label="Email" path={['personal', 'email']} type="email" autoComplete="email" />
        <Field label="Phone" path={['personal', 'phone']} type="tel" autoComplete="tel" />
        <Field label="Location" path={['personal', 'location']} placeholder="City, State" className="sm:col-span-2" />
      </div>
      <h3 className="mb-2 mt-5 text-sm font-semibold text-navy-800">Links</h3>
      <RowList path={['personal', 'links']} noun="Link" addLabel="Add link" empty="GitHub, LinkedIn or a portfolio help recruiters see your work.">
        {(l, i) => (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[10rem_1fr]">
            <Field label="Label" path={['personal', 'links', i, 'label']} placeholder="GitHub" />
            <Field label="Address" path={['personal', 'links', i, 'url']} placeholder="https://github.com/you" type="url" error={urlProblem(l.url)} />
          </div>
        )}
      </RowList>
    </>
  )
}

function Summary() {
  const { draft, set } = useEditor()
  const n = wordCount(draft.summary)
  const status = summaryStatus(draft.summary)
  const tone = status === 'good' ? 'text-emerald-700' : status === 'empty' ? 'text-slate-500' : 'text-amber-600'
  const advice = status === 'short' ? `Add ${SUMMARY_WORDS.min - n} more word${SUMMARY_WORDS.min - n === 1 ? '' : 's'}` : status === 'long' ? `${n - SUMMARY_WORDS.max} over: trim it` : status === 'good' ? 'Good length' : ''
  return (
    <div>
      <label htmlFor="rb-summary" className="field-label">Professional summary</label>
      <textarea id="rb-summary" rows={5} maxLength={LIMITS.summaryChars} value={draft.summary} className="field-input resize-y" aria-describedby="rb-summary-count"
        placeholder="Two or three sentences: who you are, your strongest skills, and the role you want."
        onChange={(e) => set(['summary'], e.target.value)} />
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
        <ImproveButton kind="summary" context={draft.personal.headline} text={draft.summary} maxChars={LIMITS.summaryChars} label="summary" onApply={(t) => set(['summary'], t)} />
        <p id="rb-summary-count" className={`text-xs font-medium ${tone}`}>
          {n} {n === 1 ? 'word' : 'words'} &middot; target {SUMMARY_WORDS.min}&ndash;{SUMMARY_WORDS.max}{advice ? ` · ${advice}` : ''}
          <span className="ml-2 font-normal text-slate-400">{draft.summary.length}/{LIMITS.summaryChars}</span>
        </p>
      </div>
    </div>
  )
}

function Skills() {
  const { draft, set } = useEditor()
  return (
    <RowList path={['skills']} noun="Skill group" addLabel="Add skill group" empty="Group your skills (for example Languages, Frameworks, Tools). Aim for at least six in total."
      titleOf={(g) => g.category}>
      {(g, i) => (
        <div className="space-y-3">
          <Field label="Group name" path={['skills', i, 'category']} placeholder="Languages" />
          <TagInput label="Skills in this group" value={draft.skills[i].items} onChange={(items) => set(['skills', i, 'items'], items)} max={LIMITS.items} hint="Press Enter after each skill." />
        </div>
      )}
    </RowList>
  )
}

function Education() {
  return (
    <RowList path={['education']} noun="Education" addLabel="Add education" empty="Add your college and any school details recruiters ask for." titleOf={(e) => e.institution}>
      {(_e, i) => (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Institution" path={['education', i, 'institution']} className="sm:col-span-2" />
          <Field label="Degree" path={['education', i, 'degree']} placeholder="B.Tech" />
          <Field label="Field of study" path={['education', i, 'field']} placeholder="Information Technology" />
          <Field label="Start year" path={['education', i, 'startYear']} inputMode="numeric" placeholder="2022" />
          <Field label="End year" path={['education', i, 'endYear']} inputMode="numeric" placeholder="2026" />
          <Field label="Grade" path={['education', i, 'grade']} placeholder="8.4 CGPA" className="sm:col-span-2" />
        </div>
      )}
    </RowList>
  )
}

function Projects() {
  return (
    <RowList path={['projects']} noun="Project" addLabel="Add project" empty="Projects are the strongest section for freshers. Add two or three." titleOf={(p) => p.name}>
      {(p, i) => (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Project name" path={['projects', i, 'name']} />
            <Field label="Technologies" path={['projects', i, 'tech']} placeholder="React, Spring Boot, MySQL" />
            <Field label="Link" path={['projects', i, 'link']} type="url" placeholder="https://github.com/you/project" error={urlProblem(p.link)} className="sm:col-span-2" />
          </div>
          <BulletsEditor path={['projects', i, 'bullets']} kind="project" context={[p.name, p.tech].filter(Boolean).join(' - ')} />
        </>
      )}
    </RowList>
  )
}

function Experience() {
  return (
    <RowList path={['experience']} noun="Experience" addLabel="Add experience" empty="Internships and part-time work go here." titleOf={(x) => [x.role, x.company].filter(Boolean).join(' at ')}>
      {(x, i) => (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Role" path={['experience', i, 'role']} />
            <Field label="Company" path={['experience', i, 'company']} />
            <Field label="Start" path={['experience', i, 'start']} placeholder="May 2025" />
            <Field label="End" path={['experience', i, 'end']} placeholder="Jul 2025 or Present" />
          </div>
          <BulletsEditor path={['experience', i, 'bullets']} kind="experience" context={[x.role, x.company].filter(Boolean).join(' at ')} />
        </>
      )}
    </RowList>
  )
}

function Certifications() {
  return (
    <RowList path={['certifications']} noun="Certification" addLabel="Add certification" empty="Courses and certificates that back up your skills." titleOf={(c) => c.name}>
      {(_c, i) => (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_7rem]">
          <Field label="Name" path={['certifications', i, 'name']} />
          <Field label="Issuer" path={['certifications', i, 'issuer']} />
          <Field label="Year" path={['certifications', i, 'year']} inputMode="numeric" />
        </div>
      )}
    </RowList>
  )
}

function Achievements() {
  const { draft, set, add, remove, move } = useEditor()
  const items = draft.achievements
  return (
    <>
      {items.length === 0 && <p className="mb-1 text-sm text-slate-500">Hackathons, ranks, awards, leadership roles.</p>}
      {items.length > 0 && (
        <ul className="space-y-2.5" data-list="achievements">
          {items.map((a, i) => (
            <li key={i} className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
              <div className="flex items-start gap-2">
                <input aria-label={`Achievement ${i + 1} text`} className="field-input min-w-0 flex-1" maxLength={LIMITS.field} value={a} placeholder="Finalist, Smart India Hackathon 2025"
                  onChange={(e) => set(['achievements', i], e.target.value)} />
                <ItemControls listId="achievements" itemKey={i} index={i} count={items.length} noun="achievement"
                  onMove={(d) => move(['achievements'], i, d, i + d)} onRemove={() => remove(['achievements'], i)} />
              </div>
              <div className="mt-1.5"><ImproveButton kind="bullet" text={a} maxChars={LIMITS.field} label={`achievement ${i + 1}`} onApply={(t) => set(['achievements', i], t)} /></div>
            </li>
          ))}
        </ul>
      )}
      <AddButton onClick={() => add(['achievements'])} disabled={items.length >= LIMITS.achievements} full={`At most ${LIMITS.achievements}.`}>Add achievement</AddButton>
    </>
  )
}

const SECTIONS = [
  { id: 'personal', title: 'Personal details', icon: User, hint: 'Name, contact and links', Body: Personal },
  { id: 'summary', title: 'Summary', icon: FileText, hint: 'A short pitch, 25 to 80 words', Body: Summary },
  { id: 'education', title: 'Education', icon: GraduationCap, Body: Education },
  { id: 'skills', title: 'Skills', icon: Layers, hint: 'Grouped, at least six in total', Body: Skills },
  { id: 'projects', title: 'Projects', icon: FolderGit2, Body: Projects },
  { id: 'experience', title: 'Experience', icon: Briefcase, optional: true, Body: Experience },
  { id: 'certifications', title: 'Certifications', icon: Award, optional: true, Body: Certifications },
  { id: 'achievements', title: 'Achievements', icon: Trophy, optional: true, Body: Achievements },
]

/**
 * The section editor. Controlled: `draft` in, `onChange(nextDraft)` out. Every list can add, remove and move rows with buttons
 * (keyboard friendly, no drag and drop). `mode` ('AI' | 'BASIC') decides whether the helper buttons say Improve or Get tips;
 * `jobId` (optional) targets the suggestions at a job.
 */
export default function ResumeEditor({ draft, onChange, mode = null, onMode, jobId = null }) {
  const [open, setOpen] = useState({ personal: true, summary: true, education: true, skills: true, projects: true })
  const root = useRef(null)
  const focusMoved = useMoveFocus()
  const addedTo = useRef(null)
  const state = completeness(draft)

  // a row that was just added gets keyboard focus in its first field
  useEffect(() => {
    const list = addedTo.current
    if (!list) return
    addedTo.current = null
    const rows = root.current?.querySelectorAll(`[data-list="${list}"] > li`)
    rows?.[rows.length - 1]?.querySelector('input, textarea')?.focus()
  })

  const api = useMemo(() => ({
    draft,
    set: (path, value) => onChange(setIn(draft, path, typeof value === 'string' ? cleanInput(value) : value)),
    add: (path, item) => { const next = addItem(draft, path, item); if (next !== draft) { addedTo.current = path.join('.'); onChange(next) } },
    remove: (path, i) => onChange(removeItem(draft, path, i)),
    move: (path, i, delta, key) => { const next = moveItem(draft, path, i, delta); if (next !== draft) { focusMoved(path.join('.'), key, delta); onChange(next) } },
    mode, onMode, jobId,
  }), [draft, onChange, mode, onMode, jobId, focusMoved])

  return (
    <EditorContext.Provider value={api}>
      <div ref={root} className="space-y-4">
        <div className="card p-4 sm:p-5">
          <ProgressBar value={state.percent} label={`Resume progress: ${state.done} of ${state.total} key sections complete`} />
        </div>
        {SECTIONS.map(({ id, title, icon, hint, optional, Body }) => (
          <SectionCard key={id} id={id} title={title} icon={icon} hint={hint} optional={optional} done={state.sections[id]}
            open={!!open[id]} onToggle={() => setOpen((o) => ({ ...o, [id]: !o[id] }))}>
            <Body />
          </SectionCard>
        ))}
      </div>
    </EditorContext.Provider>
  )
}
