/**
 * Small fuzzy-ish matcher shared by the command palette. Pure functions, no DOM.
 *
 * A query is split into words and EVERY word has to match somewhere in the item (label, keywords, group...).
 * Per word, the best match wins: starts-with (100) > starts a word (80) > appears inside (50) > the letters appear in order
 * inside one word that begins with the same letter (20, e.g. "bkend" finds "Backend"). Rows are ranked by the sum, a
 * whole-query prefix of the main label earns a bonus, and ties keep their original order.
 */

const MARKS = /[̀-ͯ]/g

/** Lower-cases and strips accents without changing the string length (so highlight ranges still line up). */
export function normalize(value) {
  const text = String(value ?? '')
  const folded = text.toLowerCase().normalize('NFD').replace(MARKS, '')
  return folded.length === text.length ? folded : text.toLowerCase()
}

/** Distinct, normalized words of a query. */
export function tokenize(query) {
  const words = normalize(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  return [...new Set(words)]
}

const isWordChar = (ch) => !!ch && /[\p{L}\p{N}]/u.test(ch)

/** Best way one word matches one text: { score, ranges: [[start, end)] } (score 0 = no match). */
export function matchToken(token, text) {
  const t = normalize(text)
  if (!token || !t) return { score: 0, ranges: [] }

  let from = 0
  let inside = -1
  while (from <= t.length) {
    const idx = t.indexOf(token, from)
    if (idx < 0) break
    if (idx === 0) return { score: 100, ranges: [[0, token.length]] }
    if (!isWordChar(t[idx - 1])) return { score: 80, ranges: [[idx, idx + token.length]] }
    if (inside < 0) inside = idx
    from = idx + 1
  }
  if (inside >= 0) return { score: 50, ranges: [[inside, inside + token.length]] }

  if (token.length >= 3) {
    const wordRe = /[\p{L}\p{N}]+/gu
    let m
    while ((m = wordRe.exec(t))) {
      const word = m[0]
      if (word[0] !== token[0]) continue
      const hits = []
      let wi = 0
      for (const ch of token) {
        const at = word.indexOf(ch, wi)
        if (at < 0) { hits.length = 0; break }
        hits.push(m.index + at)
        wi = at + 1
      }
      if (hits.length) return { score: 20, ranges: hits.map((i) => [i, i + 1]) }
    }
  }
  return { score: 0, ranges: [] }
}

function mergeRanges(ranges) {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0])
  const out = []
  for (const r of sorted) {
    const last = out[out.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else out.push([r[0], r[1]])
  }
  return out
}

const asField = (f, i) => (typeof f === 'string' ? { text: f, weight: i === 0 ? 1 : 0.6 } : { text: f?.text ?? '', weight: f?.weight ?? 1 })

/**
 * Score of an item for a query. `fields`: strings or { text, weight }; the first string is the main label (weight 1), later
 * ones count 0.6 unless given. Returns 0 when any query word matches nowhere. An empty query scores 1 for everything.
 */
export function scoreFields(query, fields) {
  const tokens = tokenize(query)
  if (!tokens.length) return 1
  const list = (fields || []).filter((f) => f != null).map(asField).filter((f) => f.text)
  if (!list.length) return 0
  let total = 0
  for (const token of tokens) {
    let best = 0
    for (const f of list) best = Math.max(best, matchToken(token, f.text).score * f.weight)
    if (best <= 0) return 0
    total += best
  }
  const whole = normalize(query).trim().replace(/\s+/g, ' ')
  const main = normalize(list[0].text)
  if (main === whole) total += 60
  else if (main.startsWith(whole)) total += 40
  return total
}

/** Keeps the items that match, best first. `fieldsOf(item)` returns the fields to search. An empty query keeps everything as is. */
export function rankItems(query, items, fieldsOf) {
  if (!tokenize(query).length) return [...items]
  return items
    .map((item, index) => ({ item, index, score: scoreFields(query, fieldsOf(item)) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((r) => r.item)
}

/** Splits `text` into [{ text, match }] so the matched parts can be wrapped in <mark>. */
export function highlightParts(text, query) {
  const source = String(text ?? '')
  const tokens = tokenize(query)
  if (!source || !tokens.length) return [{ text: source, match: false }]
  const ranges = mergeRanges(tokens.flatMap((tok) => matchToken(tok, source).ranges))
  if (!ranges.length) return [{ text: source, match: false }]
  const parts = []
  let pos = 0
  for (const [start, end] of ranges) {
    if (start > pos) parts.push({ text: source.slice(pos, start), match: false })
    parts.push({ text: source.slice(start, end), match: true })
    pos = end
  }
  if (pos < source.length) parts.push({ text: source.slice(pos), match: false })
  return parts
}
