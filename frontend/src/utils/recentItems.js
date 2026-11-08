/**
 * "Recent" entries of the command palette: the last few pages / records a person opened, kept per user in localStorage.
 * Storage can be blocked or full, so every read and write is wrapped and the palette works without it.
 */
export const MAX_RECENT = 5
const key = (userId) => `ch_recent_${userId ?? 'anon'}`

function defaultStorage() {
  try { return globalThis.localStorage || null } catch { return null }
}

/** Only app-internal paths are accepted, so a tampered value can never navigate somewhere else. */
const safe = (e) => e && typeof e.to === 'string' && /^\/(?!\/)/.test(e.to) && typeof e.label === 'string' && e.label.trim()

export function loadRecent(userId, storage = defaultStorage()) {
  try {
    const raw = JSON.parse(storage?.getItem(key(userId)) ?? '[]')
    return Array.isArray(raw) ? raw.filter(safe).slice(0, MAX_RECENT).map((e) => ({ to: e.to, label: e.label.trim().slice(0, 120) })) : []
  } catch {
    return []
  }
}

/** New list with `entry` first and any older entry for the same path removed. */
export function pushRecent(list, entry, max = MAX_RECENT) {
  if (!safe(entry)) return list
  const next = { to: entry.to, label: entry.label.trim().slice(0, 120) }
  return [next, ...list.filter((e) => e.to !== next.to)].slice(0, max)
}

export function saveRecent(userId, list, storage = defaultStorage()) {
  try { storage?.setItem(key(userId), JSON.stringify(list.slice(0, MAX_RECENT))) } catch { /* private mode or quota: ignore */ }
}

/** "Backend Engineer | CampusHire" -> "Backend Engineer"; the bare site title and unread counters are dropped. */
export function titleToLabel(title) {
  const t = String(title ?? '').replace(/^\(\d+\+?\)\s*/, '').replace(/\s*\|\s*CampusHire\s*$/, '').trim()
  return t && t !== 'CampusHire' ? t : ''
}
