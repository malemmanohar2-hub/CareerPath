/**
 * Offer comparison helpers (pure, deterministic): which offers can be compared, the "best in row" facts, and a weighted
 * score that turns the student's priorities into a ranking.
 *
 * The score is a thinking aid. It only knows what the offer record contains plus what the student tells it
 * (importance sliders, a preferred city, their own 0-10 view of each company), and says so wherever it is shown.
 */

export const MIN_COMPARE = 2
export const MAX_COMPARE = 4

export const FACTORS = [
  { key: 'salary', label: 'Salary', hint: 'Compared with the best package among the offers you picked.' },
  { key: 'location', label: 'Location', hint: 'Needs your preferred city below. Without it every offer counts the same on location.' },
  { key: 'brand', label: 'Company brand and growth', hint: 'The offer record has nothing on this, so it uses your own 0 to 10 rating of each company.' },
  { key: 'joining', label: 'Joining date flexibility', hint: 'A later start gives you more room, for example to finish your degree. Set it low if you would rather start early.' },
]

export const DEFAULT_WEIGHTS = { salary: 7, location: 5, brand: 5, joining: 3 }

const NEUTRAL = 0.5
const DAY_MS = 86400000
const SOON_HOURS = 48

const time = (v) => {
  if (v == null || v === '') return null
  const t = new Date(v).getTime()
  return Number.isNaN(t) ? null : t
}
const num = (v) => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
const round1 = (n) => Math.round(n * 10) / 10

/** A published offer whose deadline (if any) has not passed. Accepted, declined, withdrawn and expired offers are not open. */
export function isOpenOffer(o, now = Date.now()) {
  if (!o || o.status !== 'PUBLISHED') return false
  const t = time(o.validUntil)
  return t == null || t > now
}

/** The offers that can be compared, soonest deadline first (no deadline last), then by id so the order never jumps around. */
export function openOffers(list, now = Date.now()) {
  if (!Array.isArray(list)) return []
  return list.filter((o) => isOpenOffer(o, now)).sort((a, b) => {
    const ta = time(a.validUntil) ?? Infinity
    const tb = time(b.validUntil) ?? Infinity
    return ta === tb ? Number(a.id) - Number(b.id) : ta < tb ? -1 : 1
  })
}

/** True when an offer is within 48 hours of its deadline. */
export function isUrgent(o, now = Date.now()) {
  const t = time(o?.validUntil)
  return t != null && t > now && t - now < SOON_HOURS * 3600000
}

/** One unique, readable name per offer: the company, plus the role when one company made several offers. */
export function offerLabels(offers) {
  const count = {}
  offers.forEach((o) => { count[o.companyName] = (count[o.companyName] || 0) + 1 })
  return Object.fromEntries(offers.map((o) => [o.id, count[o.companyName] > 1 ? `${o.companyName} (${o.designation || o.jobTitle || `#${o.id}`})` : o.companyName]))
}

const WORK_MODES = [
  [/\b(remote|work from home|wfh)\b/i, 'Remote'],
  [/\bhybrid\b/i, 'Hybrid'],
  [/\b(on-?site|work from office|in-?office)\b/i, 'On-site'],
]

/** Remote / Hybrid / On-site when the location, role or terms say so; null when the offer does not mention it. */
export function workMode(o) {
  const text = [o?.location, o?.designation, o?.terms].filter(Boolean).join(' ')
  for (const [re, label] of WORK_MODES) if (re.test(text)) return label
  return null
}

/** What a slider value means in words (also the spoken value of the slider). */
export function importanceLabel(n) {
  const v = clamp(Math.round(Number(n) || 0), 0, 10)
  if (v === 0) return 'Does not matter'
  if (v <= 3) return 'Low importance'
  if (v <= 6) return 'Medium importance'
  if (v <= 9) return 'High importance'
  return 'Most important'
}

/** Keeps only whole numbers 0-10 for the four factors; anything else falls back to the default. */
export function cleanWeights(w) {
  const out = {}
  FACTORS.forEach(({ key }) => {
    const n = num(w?.[key])
    out[key] = n == null ? DEFAULT_WEIGHTS[key] : clamp(Math.round(n), 0, 10)
  })
  return out
}

/** Whatever is stored or passed in -> { weights, city, ratings } with every value checked. */
export function cleanSettings(raw) {
  const ratings = {}
  if (raw && typeof raw.ratings === 'object' && raw.ratings) {
    Object.entries(raw.ratings).forEach(([id, r]) => {
      const n = num(r)
      if (n != null) ratings[id] = clamp(Math.round(n), 0, 10)
    })
  }
  return { weights: cleanWeights(raw?.weights), city: typeof raw?.city === 'string' ? raw.city.slice(0, 60) : '', ratings }
}

export const defaultSettings = () => cleanSettings(null)

const storageKey = (userId) => `campushire.offers.compare.${userId ?? 'anonymous'}`
const browserStorage = () => {
  try { return globalThis.localStorage || null } catch { return null }
}

/** The student's saved priorities, per user. Missing, broken or blocked storage gives the defaults. */
export function loadSettings(userId, storage = browserStorage()) {
  try {
    const raw = storage?.getItem(storageKey(userId))
    return raw ? cleanSettings(JSON.parse(raw)) : defaultSettings()
  } catch {
    return defaultSettings()
  }
}

export function saveSettings(userId, settings, storage = browserStorage()) {
  try { storage?.setItem(storageKey(userId), JSON.stringify(cleanSettings(settings))); return true } catch { return false }
}

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * Per-factor scores from 0 to 1. A missing fact scores a neutral 0.5 and is flagged `missing`, so it neither wins nor loses the offer.
 * `neutral` means the factor cannot tell the offers apart (for instance location when no city was given).
 */
function factorScores(offers, { city, ratings }) {
  const pkgs = offers.map((o) => num(o.packageLpa)).map((n) => (n != null && n > 0 ? n : null))
  const bestPkg = Math.max(...pkgs.filter((n) => n != null), 0)
  const dates = offers.map((o) => time(o.joiningDate))
  const knownDates = dates.filter((d) => d != null)
  const minD = Math.min(...knownDates)
  const maxD = Math.max(...knownDates)
  const wanted = norm(city)

  return offers.map((o, i) => {
    const salary = pkgs[i] == null || bestPkg === 0
      ? { score: NEUTRAL, missing: true }
      : { score: clamp(1 - (2 * (bestPkg - pkgs[i])) / bestPkg, 0, 1) } // 50% below the best earns 0

    let location
    if (!wanted) location = { score: NEUTRAL, neutral: true }
    else if (!norm(o.location)) location = { score: NEUTRAL, missing: true }
    else if (norm(o.location).includes(wanted)) location = { score: 1, match: true }
    else if (workMode(o) === 'Remote') location = { score: 0.8, remote: true }
    else location = { score: 0.25 }

    const r = num(ratings?.[o.id])
    const brand = r == null ? { score: NEUTRAL, missing: true } : { score: clamp(r, 0, 10) / 10 }

    let joining
    if (dates[i] == null) joining = { score: NEUTRAL, missing: true }
    else if (knownDates.length < 2 || maxD === minD) joining = { score: NEUTRAL, neutral: true }
    else joining = { score: (dates[i] - minD) / (maxD - minD) }

    return { salary, location, brand, joining }
  })
}

const byTieBreak = (a, b) => {
  const pa = num(a.offer.packageLpa) ?? -1
  const pb = num(b.offer.packageLpa) ?? -1
  if (pa !== pb) return pb - pa
  const da = time(a.offer.validUntil) ?? Infinity
  const db = time(b.offer.validUntil) ?? Infinity
  if (da !== db) return da < db ? -1 : 1
  return Number(a.offer.id) - Number(b.offer.id)
}

/**
 * Ranks offers by the student's priorities. Score = sum(weight x factor score) / sum(weights), as 0-100 with one decimal.
 * Offers with the same score share a rank (`tied: true`) and are listed by package, then deadline, then id.
 * When every weight is 0 there is nothing to rank by: `allZero` is true and every offer scores 0 at rank 1.
 */
export function scoreOffers(offers, settings) {
  const s = cleanSettings(settings)
  const list = Array.isArray(offers) ? offers : []
  const total = FACTORS.reduce((sum, f) => sum + s.weights[f.key], 0)
  const factors = factorScores(list, s)
  const scored = list.map((offer, i) => {
    const score = total === 0 ? 0 : round1((FACTORS.reduce((sum, f) => sum + s.weights[f.key] * factors[i][f.key].score, 0) / total) * 100)
    return { offer, score, factors: factors[i] }
  }).sort((a, b) => b.score - a.score || byTieBreak(a, b))
  const ranked = scored.map((r) => {
    const better = scored.filter((x) => x.score > r.score).length
    const same = scored.filter((x) => x.score === r.score).length
    return { ...r, rank: better + 1, tied: same > 1 }
  })
  return { ranked, allZero: total === 0, weights: s.weights }
}

/**
 * Which offers are best in each comparable row, as lists of ids (several on a tie). A row is left out when fewer than two
 * offers have the fact or when all of them are equal, so a badge only appears when it tells something apart.
 */
export function bestValues(offers, ratings = {}) {
  const pick = (value, better) => {
    const known = offers.map((o) => [o.id, value(o)]).filter(([, v]) => v != null)
    if (known.length < 2) return []
    const best = known.reduce((m, [, v]) => (better(v, m) ? v : m), known[0][1])
    if (known.every(([, v]) => v === best)) return []
    return known.filter(([, v]) => v === best).map(([id]) => id)
  }
  return {
    package: pick((o) => { const n = num(o.packageLpa); return n != null && n > 0 ? n : null }, (a, b) => a > b),
    deadline: pick((o) => time(o.validUntil), (a, b) => a < b),
    joining: pick((o) => time(o.joiningDate), (a, b) => a < b),
    brand: pick((o) => num(ratings?.[o.id]), (a, b) => a > b),
  }
}

const money = (o) => `${num(o.packageLpa)} LPA`

/** One sentence on why an offer leads for one factor, or null when it has nothing to say. */
function reason(key, row, offers, settings) {
  const o = row.offer
  if (key === 'salary') {
    const best = Math.max(...offers.map((x) => num(x.packageLpa) ?? 0))
    return num(o.packageLpa) === best ? `the highest package (${money(o)})` : `a strong package (${money(o)})`
  }
  if (key === 'location') return row.factors.location.remote ? 'the option to work remotely' : `a location (${o.location}) that matches ${settings.city}`
  if (key === 'brand') return `your ${num(settings.ratings[o.id])}/10 rating of its brand and growth`
  return 'the later joining date, which gives you more room'
}

/** The one-line "why" for the top pick. Honest about ties and thin margins. Returns null with fewer than two offers or no weights. */
export function explainTopPick(result, settings) {
  const s = cleanSettings(settings)
  const { ranked, allZero } = result
  if (ranked.length < 2 || allZero) return null
  const names = offerLabels(ranked.map((r) => r.offer))
  const leaders = ranked.filter((r) => r.rank === 1)
  if (leaders.length > 1) return `${leaders.map((r) => names[r.offer.id]).join(' and ')} are tied on your priorities, so the numbers alone cannot separate them.`

  const top = ranked[0]
  const others = ranked.slice(1)
  const edges = FACTORS
    .filter((f) => s.weights[f.key] > 0 && !top.factors[f.key].missing && !top.factors[f.key].neutral)
    .map((f) => ({ key: f.key, edge: s.weights[f.key] * (top.factors[f.key].score - others.reduce((m, r) => m + r.factors[f.key].score, 0) / others.length) }))
    .filter((e) => e.edge > 0.001)
    .sort((a, b) => b.edge - a.edge || FACTORS.findIndex((f) => f.key === a.key) - FACTORS.findIndex((f) => f.key === b.key))
    .slice(0, 2)
  const gap = top.score - ranked[1].score
  const close = gap < 3 ? ' The gap is small, so treat it as close to a tie.' : ''
  if (edges.length === 0) return `${names[top.offer.id]} edges ahead, but the offers are very close on what you said matters.${close}`
  const because = edges.map((e) => reason(e.key, top, ranked.map((r) => r.offer), s)).join(' and ')
  return `${names[top.offer.id]} leads on your priorities, mostly because of ${because}.${close}`
}
