/** 'Good morning' (5-11), 'Good afternoon' (12-16), 'Good evening' (17 onward and before 5). */
export function greetingFor(date = new Date()) {
  const h = date.getHours()
  if (h >= 5 && h < 12) return 'Good morning'
  if (h >= 12 && h < 17) return 'Good afternoon'
  return 'Good evening'
}

/** "Friday, 6 November" in the user's locale. */
export function longDate(date = new Date()) {
  return date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
}

/** First word of a full name, or '' when there is none. */
export const firstName = (fullName) => String(fullName || '').trim().split(/\s+/)[0] || ''
