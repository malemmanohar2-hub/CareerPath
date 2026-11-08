import { useCallback, useEffect, useRef, useState } from 'react'
import { loadRecent, pushRecent, saveRecent, titleToLabel } from '../utils/recentItems'

/**
 * Recent pages / records for one user. `remember({ to, label })` records an entry explicitly (the palette does this for the
 * record a person opened). The hook also records every page visited: by its sidebar label when `labels` (a Map path -> label)
 * knows it, otherwise by the tab title once the page has set it, unless that path is already listed with a better label.
 */
export default function useRecentItems(userId, pathname, labels) {
  const [recent, setRecent] = useState(() => loadRecent(userId))
  const latest = useRef(recent)
  latest.current = recent

  useEffect(() => { setRecent(loadRecent(userId)) }, [userId])

  const remember = useCallback((entry) => {
    const next = pushRecent(latest.current, entry)
    if (next === latest.current) return
    latest.current = next
    setRecent(next)
    saveRecent(userId, next)
  }, [userId])

  useEffect(() => {
    const known = labels?.get(pathname)
    if (known) { remember({ to: pathname, label: known }); return undefined }
    const timer = setTimeout(() => {
      if (latest.current.some((e) => e.to === pathname)) return
      const label = titleToLabel(document.title)
      if (label) remember({ to: pathname, label })
    }, 900)
    return () => clearTimeout(timer)
  }, [pathname, labels, remember])

  return { recent, remember }
}
