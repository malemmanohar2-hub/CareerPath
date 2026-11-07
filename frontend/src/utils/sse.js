/**
 * Server-sent events, parsed by hand: the assistant answers a POST, and EventSource only does GET.
 *
 * `createSseParser()` is a small state machine fed with decoded text. It copes with
 *   - frames split anywhere between chunks (even in the middle of a field name or a CRLF pair),
 *   - CRLF, LF and lone CR line endings,
 *   - comment lines (": keep-alive") and unknown fields (id, retry), which are ignored,
 *   - several `data:` lines in one frame (joined with a newline),
 *   - an optional space after the colon, and a leading byte order mark.
 * `readSseStream()` pumps a fetch body through a streaming TextDecoder (so a multi-byte character cut in half by a chunk
 * boundary is decoded correctly) into the parser.
 */

export function createSseParser() {
  let buffer = ''
  let first = true
  let event = ''
  let data = []
  let hasData = false

  const dispatch = (out) => {
    if (hasData) out.push({ event: event || 'message', data: data.join('\n') })
    event = ''
    data = []
    hasData = false
  }

  const line = (text, out) => {
    if (text === '') { dispatch(out); return }
    if (text.startsWith(':')) return // comment
    const at = text.indexOf(':')
    const field = at === -1 ? text : text.slice(0, at)
    let value = at === -1 ? '' : text.slice(at + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'event') event = value
    else if (field === 'data') { data.push(value); hasData = true }
    // `id` and `retry` carry nothing this app needs
  }

  const drain = (out, final) => {
    let start = 0
    for (let i = 0; i < buffer.length; i++) {
      const c = buffer[i]
      if (c !== '\n' && c !== '\r') continue
      if (c === '\r' && i === buffer.length - 1 && !final) break // might be the first half of CRLF: wait for the next chunk
      line(buffer.slice(start, i), out)
      if (c === '\r' && buffer[i + 1] === '\n') i++
      start = i + 1
    }
    buffer = buffer.slice(start)
  }

  return {
    /** Feed decoded text; returns the events completed by it. */
    feed(chunk) {
      let text = String(chunk ?? '')
      if (first && text) { first = false; if (text.charCodeAt(0) === 0xfeff) text = text.slice(1) }
      buffer += text
      const out = []
      drain(out, false)
      return out
    },
    /** The stream ended: finish the last line and, leniently, the last frame even without its blank line. */
    end() {
      const out = []
      drain(out, true)
      if (buffer) { line(buffer, out); buffer = '' }
      dispatch(out)
      return out
    },
  }
}

/** Parses the JSON payload of an event; anything that is not valid JSON comes back as `{ raw }`. */
export function eventJson(evt) {
  try {
    const v = JSON.parse(evt.data)
    return v && typeof v === 'object' ? v : { raw: evt.data }
  } catch {
    return { raw: evt.data }
  }
}

/** Parses a whole SSE document at once (tests, and browsers that hand over the body as text). */
export function parseSseText(text) {
  const p = createSseParser()
  return [...p.feed(text), ...p.end()]
}

/**
 * Reads a fetch `response.body` to the end, calling `onEvent` for every event as soon as it is complete.
 * Stops quietly when `signal` aborts (the reader is cancelled).
 */
export async function readSseStream(body, onEvent, { signal } = {}) {
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8')
  const parser = createSseParser()
  const onAbort = () => { reader.cancel().catch(() => {}) }
  if (signal) {
    if (signal.aborted) onAbort()
    else signal.addEventListener('abort', onAbort, { once: true })
  }
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      const text = decoder.decode(value, { stream: true })
      for (const e of parser.feed(text)) onEvent(e)
    }
    if (signal?.aborted) return // cancelled by the caller: whatever half-frame is left is not an answer
    const rest = decoder.decode()
    for (const e of [...(rest ? parser.feed(rest) : []), ...parser.end()]) onEvent(e)
  } finally {
    signal?.removeEventListener('abort', onAbort)
    try { reader.releaseLock() } catch { /* already released */ }
  }
}
