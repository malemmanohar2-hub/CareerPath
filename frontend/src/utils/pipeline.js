/**
 * Kanban helpers for the recruiter pipeline. The columns follow the application flow; which moves are allowed is decided by the
 * server and arrives on each row as `allowedActions`, so the board never offers a move the backend would refuse.
 */
export const PIPELINE_COLUMNS = [
  'APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'ASSESSMENT', 'TECHNICAL_INTERVIEW', 'HR_INTERVIEW', 'SELECTED', 'REJECTED',
  'OFFER_ACCEPTED', 'OFFER_DECLINED', 'WITHDRAWN',
]

/** These columns always show, even when empty; the rest (outcomes after an offer) only appear once someone is in them. */
export const CORE_COLUMNS = PIPELINE_COLUMNS.slice(0, 8)

export const VIEW_KEY = 'campushire.recruiter.applications.view'

/** Can this card be moved into that column? */
export const canMove = (row, target) => !!row && row.status !== target && Array.isArray(row.allowedActions) && row.allowedActions.includes(target)

/** The columns to draw, in flow order. A status the board does not know about still gets a column rather than vanishing. */
export function visibleColumns(rows) {
  const present = new Set(rows.map((r) => r.status))
  const unknown = [...present].filter((s) => !PIPELINE_COLUMNS.includes(s))
  return [...PIPELINE_COLUMNS.filter((s) => CORE_COLUMNS.includes(s) || present.has(s)), ...unknown]
}

/** { STATUS: [rows] } with every visible column present. */
export function groupByStatus(rows) {
  const groups = Object.fromEntries(visibleColumns(rows).map((s) => [s, []]))
  for (const r of rows) groups[r.status].push(r)
  return groups
}

/** Applies a pending (optimistic) move: the card shows in its new column and cannot be moved again until the server confirms. */
export function applyOverrides(rows, overrides) {
  return rows.map((r) => (overrides[r.applicationId] ? { ...r, status: overrides[r.applicationId], allowedActions: [], pending: true } : r))
}

/** The saved view choice, or 'list' when nothing valid is stored (or storage is blocked). */
export function readView(storage = (() => { try { return globalThis.localStorage } catch { return null } })()) {
  try {
    return storage?.getItem(VIEW_KEY) === 'board' ? 'board' : 'list'
  } catch {
    return 'list'
  }
}

export function saveView(view, storage = (() => { try { return globalThis.localStorage } catch { return null } })()) {
  try { storage?.setItem(VIEW_KEY, view === 'board' ? 'board' : 'list') } catch { /* not remembered */ }
}
