import { useEffect, useState } from 'react'
import { settingsService } from '../services/phase9Service'

// One request for the whole app. A success is kept for the life of the page; a failure is forgotten so a later
// mount (for example after logging in) can try again, but mounts that overlap still share the one request.
let cached = null
let pending = null

function load() {
  if (!pending) {
    pending = Promise.resolve()
      .then(() => settingsService.publicSettings())
      .then((s) => { cached = s && typeof s === 'object' ? s : null; return cached })
      .catch(() => null)
      .finally(() => { pending = null })
  }
  return pending
}

/** Test helper: forget what was fetched. */
export function resetPublicSettings() {
  cached = null
  pending = null
}

/** The public settings ({ institutionName, season, banner, ... }). `settings` stays null if they cannot be loaded. Never throws. */
export default function usePublicSettings() {
  const [state, setState] = useState({ settings: cached, loading: !cached })

  useEffect(() => {
    if (cached) { setState({ settings: cached, loading: false }); return undefined }
    let alive = true
    load().then((settings) => { if (alive) setState({ settings, loading: false }) })
    return () => { alive = false }
  }, [])

  return state
}

export { usePublicSettings }
