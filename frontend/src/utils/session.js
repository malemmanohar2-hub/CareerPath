/**
 * The backend sets a readable "ch_session=1" hint cookie at login and clears it at logout. It contains no secret
 * and grants nothing; it only lets the SPA skip /auth/me and /auth/refresh (which would just 401) for visitors
 * who have never logged in.
 */
export function hasSessionHint() {
  return typeof document !== 'undefined' && /(?:^|;\s*)ch_session=1(?:;|$)/.test(document.cookie)
}
