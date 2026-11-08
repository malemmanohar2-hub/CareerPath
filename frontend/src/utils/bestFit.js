import { parseApiError } from '../services/api'

/** Helpers for the recruiter's best-fit page (docs/API_BEST_FIT_LEADERBOARD.md, part 1). Pure, so they are easy to test. */

export const MIN_SCORE_OPTIONS = [
  { value: 0, label: 'All scores' },
  { value: 50, label: '50 and above' },
  { value: 70, label: '70 and above' },
  { value: 80, label: '80 and above' },
]

const VERDICTS = {
  STRONG: { label: 'Strong fit', tone: 'success' },
  GOOD: { label: 'Good fit', tone: 'info' },
  PARTIAL: { label: 'Partial fit', tone: 'warning' },
  LOW: { label: 'Low fit', tone: 'neutral' },
}

/** { label, tone } for a verdict code; an unknown one reads as low rather than crashing. */
export const verdictMeta = (verdict) => VERDICTS[verdict] || VERDICTS.LOW

export const MAX_MESSAGE = 500
export const BULK_CHOICES = [3, 5, 10]
export const MAX_BULK = 10

/** The invitation text a recruiter starts from. Never longer than the server allows, never contains < or >. */
export function defaultInviteMessage(name, jobTitle) {
  const first = String(name || '').trim().split(/\s+/)[0] || 'there'
  const title = String(jobTitle || 'this role').replace(/[<>]/g, '')
  return `Hi ${first.replace(/[<>]/g, '')}, your skills look like a strong match for our ${title} opening. We would love for you to apply.`.slice(0, MAX_MESSAGE)
}

/** Applies the page filters. minScore is a number (0 = everything). */
export function filterItems(items, { minScore = 0, hideIneligible = false } = {}) {
  return (items || []).filter((i) => i.score >= minScore && !(hideIneligible && !i.eligible))
}

/** A single invitation can go to anyone who has neither been invited nor applied. */
export const isInvitable = (item) => !item.alreadyInvited && !item.alreadyApplied

/** "Invite top N" also skips students who are not eligible for the job. */
export const isBulkInvitable = (item) => isInvitable(item) && item.eligible

/** The first N students (never more than MAX_BULK) from the ranked list that "Invite top N" would really invite. */
export function pickTop(items, n) {
  const count = Math.max(0, Math.min(MAX_BULK, Number(n) || 0))
  return (items || []).filter(isBulkInvitable).slice(0, count)
}

/** { shown, more }: the first `limit` skills and how many were left out ("+N more"). */
export function previewSkills(skills, limit = 4) {
  const list = Array.isArray(skills) ? skills : []
  return { shown: list.slice(0, limit), more: Math.max(0, list.length - limit) }
}

/**
 * Reads a failed invitation: a 409 that says the student was already invited (or has already applied) is not a failure for the page,
 * the row simply shows that state. Anything else keeps the server's message.
 */
export function classifyInviteError(error) {
  const e = parseApiError(error)
  const text = e.message.toLowerCase()
  if (e.status === 409 && text.includes('already invited')) return { kind: 'invited', message: e.message }
  if (e.status === 409 && text.includes('already applied')) return { kind: 'applied', message: e.message }
  return { kind: 'error', message: e.message }
}

/** Totals for the report after "Invite top N". results: [{ outcome: 'sent' | 'already' | 'failed' }]. */
export function summarizeBulk(results) {
  const count = (o) => results.filter((r) => r.outcome === o).length
  return { sent: count('sent'), already: count('already'), failed: count('failed'), total: results.length }
}

/** A score band for the small progress ring, matching ScoreRing's colours. */
export const scoreTone = (score) => (score >= 80 ? 'success' : score >= 50 ? 'info' : 'warning')
