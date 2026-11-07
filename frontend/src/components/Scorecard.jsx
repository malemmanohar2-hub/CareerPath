import { useState } from 'react'
import { Pencil, RotateCcw, Sparkles } from 'lucide-react'
import ProgressRing from './ProgressRing'
import ScoreBar from './ScoreBar'
import Button from './Button'
import ScoreOverrideModal from './ScoreOverrideModal'

/**
 * Advisory scorecard: the overall match, then one line per criterion with the reason behind the number.
 * A recruiter's own score replaces the automatic one for that line and is always labelled as theirs.
 */
export default function Scorecard({ scorecard, onSetScore, onClearScore, readOnly = false }) {
  const [editing, setEditing] = useState(null)
  const [clearing, setClearing] = useState(null)
  if (!scorecard) return null
  const { overall, coveragePercent, lines } = scorecard

  const clear = async (code) => {
    setClearing(code)
    try { await onClearScore(code) } finally { setClearing(null) }
  }

  return (
    <section className="card p-5" aria-labelledby="scorecard-h">
      <div className="flex flex-wrap items-center gap-6">
        {overall != null ? <ProgressRing value={overall} size={112} stroke={10} label="Match" /> : (
          <div className="flex h-28 w-28 items-center justify-center rounded-full border-4 border-dashed border-slate-200 text-center text-xs text-slate-500">Not scored yet</div>
        )}
        <div className="min-w-[12rem] flex-1">
          <h2 id="scorecard-h" className="flex items-center gap-2 text-base font-semibold"><Sparkles className="h-4 w-4 text-sky-500" aria-hidden="true" />Match score</h2>
          <p className="mt-1 text-sm text-slate-500">
            A guide to help you review faster, built from the job's weighted criteria. You decide who moves forward.
          </p>
          {overall != null && coveragePercent < 100 && (
            <p className="mt-1.5 text-xs text-amber-700">Based on {coveragePercent}% of the weights. The rest has no score yet.</p>
          )}
        </div>
      </div>

      <ul className="mt-5 divide-y divide-slate-100">
        {lines.map((l) => {
          const counted = l.weight > 0
          return (
            <li key={l.code} className={`py-3.5 ${counted ? '' : 'opacity-60'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-navy-900">{l.label}
                  <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">{counted ? `${l.weight}% of total` : 'Not counted'}</span>
                </p>
                {!readOnly && (
                  <div className="flex gap-1.5">
                    <Button variant="secondary" className="!px-2.5 !py-1 text-xs" onClick={() => setEditing(l)} aria-label={`Set your own score for ${l.label}`}><Pencil className="h-3.5 w-3.5" aria-hidden="true" />{l.manualScore != null ? 'Change' : 'Set score'}</Button>
                    {l.manualScore != null && (
                      <Button variant="ghost" className="!px-2.5 !py-1 text-xs" loading={clearing === l.code} onClick={() => clear(l.code)} aria-label={`Reset ${l.label} to the automatic score`}><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />Reset</Button>
                    )}
                  </div>
                )}
              </div>
              <div className="mt-2"><ScoreBar score={l.effectiveScore} label={`${l.label} score`} /></div>
              {l.manualScore != null ? (
                <p className="mt-1.5 text-xs text-slate-600"><strong className="text-navy-900">Your score:</strong> {l.manualReason}
                  {l.autoScore != null && <span className="text-slate-400"> · automatic was {l.autoScore}</span>}</p>
              ) : (
                <p className="mt-1.5 text-xs text-slate-500">{l.autoReason}</p>
              )}
            </li>
          )
        })}
      </ul>
      <ScoreOverrideModal line={editing} onClose={() => setEditing(null)} onSave={onSetScore} />
    </section>
  )
}
