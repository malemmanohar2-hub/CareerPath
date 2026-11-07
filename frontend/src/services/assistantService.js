import api, { refreshSession } from './api'
import { eventJson, parseSseText, readSseStream } from '../utils/sse'

/**
 * CampusHire Assistant (docs/API_ASSISTANT.md section 1).
 *
 * `status()` is a plain axios call. `chat()` cannot be: the answer is a streamed text/event-stream reply to a POST, which only
 * fetch + a stream reader can read. So it repeats what api.js does for axios: cookies are sent (`credentials: 'include'`), the
 * XSRF-TOKEN cookie is copied into X-XSRF-TOKEN, and one 401 triggers the same single silent session refresh before one retry.
 */

export const CHAT_URL = '/api/students/assistant/chat'

export const MESSAGES = {
  expired: 'Your session has expired. Please sign in again.',
  offline: 'You appear to be offline. Reconnect and try again.',
  network: 'Cannot reach the server. Check your connection and try again.',
  interrupted: 'The connection closed before the answer was complete. Please try again.',
  rate: 'You are asking too quickly. Please wait a moment and try again.',
  forbidden: 'The assistant is only available to students.',
  invalid: 'That message could not be sent. Please shorten it and try again.',
  server: 'The assistant is temporarily unavailable. Please try again in a moment.',
  failed: 'The assistant ran into a problem. Please try again.',
}

/** The CSRF token the server put in the XSRF-TOKEN cookie ('' when there is none). */
export function xsrfToken() {
  try {
    const hit = document.cookie.split('; ').find((c) => c.startsWith('XSRF-TOKEN='))
    return hit ? decodeURIComponent(hit.slice('XSRF-TOKEN='.length)) : ''
  } catch {
    return ''
  }
}

/** The message to show for a non-2xx reply: the server's own ApiError message when it sent one, else a sensible default per status. */
async function messageFor(res) {
  let body = null
  try { body = await res.json() } catch { /* not JSON */ }
  const field = Array.isArray(body?.fieldErrors) ? body.fieldErrors.find((f) => f && typeof f.message === 'string') : null
  if (typeof body?.message === 'string' && body.message.trim()) {
    // a validation failure's own message is usually generic ("Validation failed"); the field message says what is wrong
    return res.status === 400 && field && /validat|invalid/i.test(body.message) ? field.message : body.message
  }
  if (res.status === 401) return MESSAGES.expired
  if (res.status === 403) return MESSAGES.forbidden
  if (res.status === 429) return MESSAGES.rate
  if (res.status === 400) return field ? field.message : MESSAGES.invalid
  if (res.status >= 500) return MESSAGES.server
  return MESSAGES.failed
}

const send = (payload, signal) => fetch(CHAT_URL, {
  method: 'POST',
  credentials: 'include',
  signal,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
    ...(xsrfToken() ? { 'X-XSRF-TOKEN': xsrfToken() } : {}),
  },
  body: JSON.stringify(payload),
})

export const assistantService = {
  /** { mode: 'AI' | 'BASIC', model, dailyLimit, usedToday } */
  status: () => api.get('/students/assistant/status').then((r) => r.data),

  /**
   * Asks a question and streams the answer.
   * @param payload  { messages: [{ role, content }], page, includeProfile }
   * @param handlers { onMeta({mode, model}), onDelta(text), onDone({stopReason, mode}), onError(message), signal }
   * Exactly one of onDone / onError is called, unless the signal aborts (then neither: the caller already knows).
   * Never rejects.
   */
  async chat(payload, { onMeta, onDelta, onDone, onError, signal } = {}) {
    let finished = false
    const fail = (message) => { if (!finished) { finished = true; onError?.(message) } }

    const handle = (evt) => {
      if (finished) return
      const d = eventJson(evt)
      if (evt.event === 'meta') onMeta?.(d)
      else if (evt.event === 'delta') { if (typeof d.text === 'string' && d.text) onDelta?.(d.text) }
      else if (evt.event === 'done') { finished = true; onDone?.(d) }
      else if (evt.event === 'error') fail(typeof d.message === 'string' && d.message.trim() ? d.message : MESSAGES.failed)
    }

    try {
      let res = await send(payload, signal)
      if (res.status === 401) {
        if (!(await refreshSession())) { fail(MESSAGES.expired); return }
        res = await send(payload, signal)
      }
      if (!res.ok) { fail(await messageFor(res)); return }

      if (res.body && typeof res.body.getReader === 'function') await readSseStream(res.body, handle, { signal })
      else parseSseText(await res.text()).forEach(handle)

      if (signal?.aborted) return
      fail(MESSAGES.interrupted) // the stream ended without a done or error event
    } catch (e) {
      if (signal?.aborted || e?.name === 'AbortError') return
      fail(typeof navigator !== 'undefined' && navigator.onLine === false ? MESSAGES.offline : MESSAGES.network)
    }
  },
}
