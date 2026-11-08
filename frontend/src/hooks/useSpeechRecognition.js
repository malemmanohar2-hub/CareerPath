import { useCallback, useEffect, useRef, useState } from 'react'

/** The browser's SpeechRecognition constructor (Chrome, Edge and Safari prefix it), or null when dictation is not available. */
export function getSpeechRecognition() {
  if (typeof window === 'undefined') return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

const ERRORS = {
  'not-allowed': 'Microphone access was blocked. Allow it in your browser settings to dictate, or type your answer.',
  'service-not-allowed': 'Dictation is not allowed in this browser. You can type your answer instead.',
  network: 'Dictation needs an internet connection. You can type your answer instead.',
  'audio-capture': 'No microphone was found. You can type your answer instead.',
}

/**
 * Optional dictation. `supported` is feature-detected, so a browser without it simply never shows the button.
 * Final phrases are passed to `onFinal(text)` (the caller appends them to the answer); the phrase still being recognised is
 * `interim`. `error` is a human-readable message (silence is not an error). Listening stops by itself on unmount.
 */
export default function useSpeechRecognition({ lang = 'en-IN', onFinal } = {}) {
  const Ctor = getSpeechRecognition()
  const supported = !!Ctor
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState(null)
  const recRef = useRef(null)
  const wantRef = useRef(false)
  const finalRef = useRef(onFinal)
  finalRef.current = onFinal

  const stop = useCallback(() => {
    wantRef.current = false
    try { recRef.current?.stop() } catch { /* already stopped */ }
  }, [])

  const start = useCallback(() => {
    const C = getSpeechRecognition()
    if (!C || wantRef.current) return
    setError(null)
    let rec
    try {
      rec = new C()
    } catch {
      setError(ERRORS['service-not-allowed'])
      return
    }
    rec.lang = lang
    rec.continuous = true
    rec.interimResults = true
    rec.onstart = () => setListening(true)
    rec.onresult = (event) => {
      let pending = ''
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i]
        const text = result[0]?.transcript || ''
        if (result.isFinal) { if (text.trim()) finalRef.current?.(text.trim()) } else pending += text
      }
      setInterim(pending)
    }
    rec.onerror = (event) => {
      const code = event?.error
      if (code === 'no-speech' || code === 'aborted') return
      wantRef.current = false
      setError(ERRORS[code] || 'Dictation stopped unexpectedly. You can type your answer instead.')
    }
    rec.onend = () => {
      setListening(false)
      setInterim('')
      wantRef.current = false
    }
    recRef.current = rec
    wantRef.current = true
    try {
      rec.start()
    } catch {
      wantRef.current = false
      setError(ERRORS['service-not-allowed'])
    }
  }, [lang])

  useEffect(() => () => {
    wantRef.current = false
    const rec = recRef.current
    if (rec) {
      rec.onresult = null; rec.onerror = null; rec.onend = null
      try { rec.abort() } catch { /* nothing to stop */ }
    }
  }, [])

  const clearError = useCallback(() => setError(null), [])
  return { supported, listening, interim, error, start, stop, clearError }
}
