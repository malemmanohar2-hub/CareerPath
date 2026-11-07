import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { GripVertical } from 'lucide-react'
import Avatar from './Avatar'
import Badge from './Badge'
import ScoreBar from './ScoreBar'
import { APPLICATION_STATUS, lookup } from '../utils/status'
import { canMove, groupByStatus } from '../utils/pipeline'

function Card({ row, onMove, onDragStart, onDragEnd, dragging }) {
  const movable = (row.allowedActions || []).length > 0 && !row.pending
  const place = [row.collegeName, row.department].filter(Boolean).join(' · ')
  return (
    <article
      draggable={movable}
      onDragStart={(e) => {
        if (!movable) { e.preventDefault(); return }
        e.dataTransfer?.setData('text/plain', String(row.applicationId))
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
        onDragStart(row)
      }}
      onDragEnd={onDragEnd}
      aria-label={`${row.studentName}, ${lookup(APPLICATION_STATUS, row.status).label}`}
      aria-busy={row.pending || undefined}
      className={`card card-hover p-3.5 ${movable ? 'cursor-grab active:cursor-grabbing' : ''} ${dragging ? 'opacity-40' : ''} ${row.pending ? 'opacity-70' : ''}`}
    >
      <div className="flex items-start gap-2.5">
        <Avatar name={row.studentName} size="sm" rounded="full" />
        <div className="min-w-0 flex-1">
          <Link to={`/recruiter/applications/${row.applicationId}`} className="block truncate text-sm font-semibold text-navy-900 hover:underline">{row.studentName}</Link>
          <p className="truncate text-xs text-slate-500">{place || 'Department not set'}</p>
          <p className="truncate text-xs text-slate-500">{row.jobTitle}</p>
        </div>
        {movable && <GripVertical className="mt-1 h-4 w-4 shrink-0 text-slate-300" aria-hidden />}
      </div>
      {row.matchScore != null && (
        <div className="mt-2.5"><ScoreBar score={row.matchScore} label={`${row.studentName} match score`} compact /></div>
      )}
      {movable && (
        <div className="mt-3">
          <label className="sr-only" htmlFor={`move-${row.applicationId}`}>Move {row.studentName} to</label>
          <select id={`move-${row.applicationId}`} value="" onChange={(e) => e.target.value && onMove(row, e.target.value)}
            className="field-input !rounded-lg !py-1.5 !text-xs">
            <option value="">Move to…</option>
            {row.allowedActions.map((s) => <option key={s} value={s}>{lookup(APPLICATION_STATUS, s).label}</option>)}
          </select>
        </div>
      )}
      {row.pending && <p className="mt-2 text-xs text-slate-500" role="status">Saving…</p>}
    </article>
  )
}

/**
 * Kanban view of applications: a column per stage. Drag a card onto a column (only columns the server allows light up),
 * or use the "Move to…" menu on the card, which works with the keyboard and on touch screens. `onMove(row, status)` does the change.
 */
export default function PipelineBoard({ rows, onMove }) {
  const [dragging, setDragging] = useState(null)
  const [over, setOver] = useState(null)
  const groups = useMemo(() => groupByStatus(rows), [rows])

  const end = () => { setDragging(null); setOver(null) }

  return (
    <div className="relative -mx-4 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0" role="region" aria-label="Application pipeline board" tabIndex={0}>
      <div className="flex min-w-max gap-4">
        {Object.entries(groups).map(([status, cards]) => {
          const meta = lookup(APPLICATION_STATUS, status)
          const accepts = canMove(dragging, status)
          const hot = dragging && over === status && accepts
          return (
            <section key={status} aria-label={`${meta.label}, ${cards.length} ${cards.length === 1 ? 'candidate' : 'candidates'}`}
              onDragOver={(e) => { if (accepts) { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'; if (over !== status) setOver(status) } }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver((cur) => (cur === status ? null : cur)) }}
              onDrop={(e) => { e.preventDefault(); const row = dragging; end(); if (row && canMove(row, status)) onMove(row, status) }}
              className={`flex min-h-[14rem] w-72 shrink-0 flex-col rounded-2xl border p-3 transition-colors ${hot ? 'border-sky-500 bg-sky-50 ring-2 ring-sky-200' : dragging && accepts ? 'border-dashed border-sky-300 bg-slate-50' : 'border-slate-200 bg-slate-50'} ${dragging && !accepts && dragging.status !== status ? 'opacity-60' : ''}`}>
              <header className="mb-3 flex items-center justify-between gap-2 px-1">
                <h3 className="text-sm font-semibold text-navy-900">{meta.label}</h3>
                <Badge tone={meta.tone}>{cards.length}</Badge>
              </header>
              <div className="flex flex-1 flex-col gap-2.5">
                {cards.map((r) => (
                  <Card key={r.applicationId} row={r} onMove={onMove} onDragStart={setDragging} onDragEnd={end} dragging={dragging?.applicationId === r.applicationId} />
                ))}
                {cards.length === 0 && <p className="m-auto px-2 py-6 text-center text-xs text-slate-400">{dragging && accepts ? 'Drop here' : 'No candidates'}</p>}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
