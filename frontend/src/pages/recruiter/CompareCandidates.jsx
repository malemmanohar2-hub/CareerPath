import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Scale } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import LoadState from '../../components/LoadState'
import EmptyState from '../../components/EmptyState'
import Badge from '../../components/Badge'
import Avatar from '../../components/Avatar'
import ScoreBar from '../../components/ScoreBar'
import useAsync from '../../hooks/useAsync'
import useDocumentTitle from '../../hooks/useDocumentTitle'
import { reviewService } from '../../services/reviewService'
import { APPLICATION_STATUS, lookup } from '../../utils/status'

/** Indexes of the winning cells in a row ('max' or 'min'); none if everyone ties or there is no value. */
export function bestIndexes(values, mode) {
  const nums = values.filter((v) => v != null)
  if (nums.length < 2) return new Set()
  const target = mode === 'min' ? Math.min(...nums) : Math.max(...nums)
  if (nums.every((v) => v === target)) return new Set()
  return new Set(values.map((v, i) => (v === target ? i : -1)).filter((i) => i >= 0))
}

function Compare({ ids }) {
  const { data, loading, error, reload } = useAsync(() => reviewService.compare(ids))
  useDocumentTitle('Compare candidates')

  return (
    <LoadState loading={loading} error={error} onRetry={reload}>
      {data && (() => {
        const people = data.candidates
        const rows = [
          { key: 'match', label: 'Match score', values: people.map((c) => c.scorecard.overall), best: 'max', render: (c) => <ScoreBar score={c.scorecard.overall} label={`${c.name} match score`} compact /> },
          { key: 'stage', label: 'Stage', render: (c) => { const s = lookup(APPLICATION_STATUS, c.status); return <Badge tone={s.tone}>{s.label}</Badge> } },
          { key: 'dept', label: 'Department', render: (c) => c.department },
          { key: 'cgpa', label: 'CGPA', values: people.map((c) => (c.cgpa == null ? null : Number(c.cgpa))), best: 'max', render: (c) => c.cgpa ?? '-' },
          { key: 'backlogs', label: 'Active backlogs', values: people.map((c) => c.activeBacklogs), best: 'min', render: (c) => c.activeBacklogs },
          { key: 'skills', label: 'Required skills', values: people.map((c) => c.requiredSkillsMatched), best: 'max',
            render: (c) => (<div><p>{c.requiredSkillsMatched} of {c.requiredSkillsTotal}</p>{c.missingRequired.length > 0 && <p className="text-xs text-red-600">Missing: {c.missingRequired.join(', ')}</p>}</div>) },
          { key: 'projects', label: 'Projects', values: people.map((c) => c.projectCount), best: 'max', render: (c) => c.projectCount },
          { key: 'internship', label: 'Internship / experience', values: people.map((c) => c.internshipMonths), best: 'max', render: (c) => `${c.internshipMonths} ${c.internshipMonths === 1 ? 'month' : 'months'}` },
          { key: 'certs', label: 'Certifications', values: people.map((c) => c.certificationCount), best: 'max', render: (c) => c.certificationCount },
          { key: 'resume', label: 'Resume', render: (c) => `Version ${c.resumeVersion}` },
        ]
        const breakdown = people[0].scorecard.lines.filter((l) => l.weight > 0).map((l, idx) => ({
          key: l.code, label: `${l.label} (${l.weight}%)`, values: people.map((c) => c.scorecard.lines.find((x) => x.code === l.code)?.effectiveScore ?? null), best: 'max',
          render: (c) => <ScoreBar score={c.scorecard.lines.find((x) => x.code === l.code)?.effectiveScore ?? null} label={`${c.name} ${l.label}`} compact />, idx,
        }))
        const all = [...rows, ...breakdown]

        return (
          <>
            <Link to="/recruiter/applications" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-navy-900"><ArrowLeft className="h-4 w-4" aria-hidden="true" />All applications</Link>
            <PageHeader title="Compare candidates" subtitle={`${people.length} candidates for ${data.jobTitle}. The best value in each row is highlighted.`} />
            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[38rem] text-left text-sm">
                  <caption className="sr-only">Side-by-side comparison of candidates for {data.jobTitle}</caption>
                  <thead>
                    <tr className="bg-slate-50">
                      <th scope="col" className="w-44 px-4 py-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Candidate</th>
                      {people.map((c) => (
                        <th key={c.applicationId} scope="col" className="px-4 py-4 align-top">
                          <div className="flex items-center gap-2.5">
                            <Avatar name={c.name} size="md" rounded="full" />
                            <div><Link to={`/recruiter/applications/${c.applicationId}`} className="font-semibold text-navy-900 hover:underline">{c.name}</Link><p className="text-xs font-normal text-slate-500">{c.graduationYear ?? ''}</p></div>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {all.map((row) => {
                      const winners = row.values ? bestIndexes(row.values, row.best) : new Set()
                      return (
                        <tr key={row.key}>
                          <th scope="row" className="px-4 py-3 text-left text-xs font-semibold text-slate-600">{row.label}</th>
                          {people.map((c, i) => (
                            <td key={c.applicationId} className={`px-4 py-3 ${winners.has(i) ? 'bg-emerald-50 font-semibold text-emerald-900' : ''}`}>
                              {row.render(c)}
                              {winners.has(i) && <span className="sr-only"> (best)</span>}
                            </td>
                          ))}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-500">Scores are advisory. Open a candidate for the reasons behind every number.</p>
          </>
        )
      })()}
    </LoadState>
  )
}

export default function CompareCandidates() {
  const [params] = useSearchParams()
  const raw = params.get('ids') || ''
  const ids = [...new Set(raw.split(',').map((s) => s.trim()).filter((s) => /^\d+$/.test(s)))]
  if (ids.length < 2 || ids.length > 4) {
    return (
      <>
        <PageHeader title="Compare candidates" />
        <EmptyState icon={Scale} title="Choose 2 to 4 candidates" description="Select candidates of the same job on the Applications page, then choose Compare." />
        <Link to="/recruiter/applications" className="btn btn-primary mt-4">Go to applications</Link>
      </>
    )
  }
  return <Compare key={ids.join(',')} ids={ids} />
}
