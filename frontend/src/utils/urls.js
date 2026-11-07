/** Only http(s) links are ever rendered as hrefs. Anything else (javascript:, data:, ...) becomes null. */
export function safeHref(value) {
  if (typeof value !== 'string') return null
  const v = value.trim()
  return /^https?:\/\/[^\s<>]+$/i.test(v) ? v : null
}

/** "github.com/you" style label for a link, falling back to the raw text. */
export function linkLabel(value) {
  const href = safeHref(value)
  if (!href) return null
  try {
    const u = new URL(href)
    return `${u.hostname.replace(/^www\./, '')}${u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '')}`
  } catch {
    return href
  }
}
