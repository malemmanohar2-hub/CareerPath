import { useCallback, useEffect, useRef, useState } from 'react'
import { assistantService } from '../services/assistantService'
import {
  buildPayloadMessages, loadHistory, loadIncludeProfile, saveHistory, saveIncludeProfile, validateInput,
} from '../utils/assistant'

let counter = 0
const nextId = () => `m${Date.now().toString(36)}${(counter++).toString(36)}`

/**
 * The state of one assistant conversation.
 *
 * - `messages`: [{ id, role, content, streaming?, error?, stopReason? }]. While an answer streams its text grows inside ONE
 *   assistant message. `error` marks a failed turn (the partial text, if any, stays visible and can be retried).
 * - The conversation is kept in localStorage per user (finished, successful turns only, newest 40) and the request carries
 *   only the last 20, forced to alternate roles (see buildPayloadMessages).
 * - `stop()` aborts the request and keeps whatever text had arrived.
 */
export default function useAssistant({ userId, page = 'other', service = assistantService, storage } = {}) {
  const [messages, setMessages] = useState(() => loadHistory(userId, storage))
  const [includeProfile, setIncludeProfileState] = useState(() => loadIncludeProfile(userId, storage))
  const [streaming, setStreaming] = useState(false)
  const [mode, setMode] = useState(null) // 'AI' | 'BASIC' | null (not known yet)
  const [usage, setUsage] = useState(null) // { dailyLimit, usedToday }
  const [notice, setNotice] = useState(null) // a problem with what was typed

  const list = useRef(messages)
  const abort = useRef(null)
  const live = useRef({ page, includeProfile, userId })
  live.current = { page, includeProfile, userId }

  const commit = useCallback((next) => {
    list.current = typeof next === 'function' ? next(list.current) : next
    setMessages(list.current)
  }, [])
  const persist = useCallback(() => saveHistory(live.current.userId, list.current, storage), [storage])
  const patch = useCallback((id, changes) => commit((all) => all.map((m) => (m.id === id ? { ...m, ...changes } : m))), [commit])

  // another user signed in on this browser: show their conversation, not the previous one
  const lastUser = useRef(userId)
  useEffect(() => {
    if (lastUser.current === userId) return
    lastUser.current = userId
    abort.current?.abort()
    abort.current = null
    setStreaming(false)
    commit(loadHistory(userId, storage))
    setIncludeProfileState(loadIncludeProfile(userId, storage))
  }, [userId, storage, commit])

  useEffect(() => () => { abort.current?.abort() }, [])

  /** Streams an answer to the conversation `history` (which must end with the student's message). */
  const run = useCallback(async (history) => {
    const payload = buildPayloadMessages(history)
    if (!payload.length) return
    const id = nextId()
    const ctl = new AbortController()
    abort.current = ctl
    commit([...history, { id, role: 'assistant', content: '', streaming: true }])
    setStreaming(true)
    setNotice(null)
    const current = () => abort.current === ctl && !ctl.signal.aborted

    await service.chat(
      { messages: payload, page: live.current.page, includeProfile: live.current.includeProfile },
      {
        signal: ctl.signal,
        onMeta: (m) => { if (current() && (m?.mode === 'AI' || m?.mode === 'BASIC')) setMode(m.mode) },
        onDelta: (text) => { if (current()) commit((all) => all.map((m) => (m.id === id ? { ...m, content: m.content + text } : m))) },
        onDone: (d) => {
          if (!current()) return
          patch(id, { streaming: false, stopReason: d?.stopReason })
          if (d?.mode === 'AI' || d?.mode === 'BASIC') setMode(d.mode)
          setUsage((u) => (u ? { ...u, usedToday: u.usedToday + 1 } : u))
          persist()
        },
        onError: (message) => {
          if (!current()) return
          patch(id, { streaming: false, error: message })
          persist()
        },
      },
    )

    // the request is over, however it ended (a stub that never calls done/error must not leave the panel stuck)
    if (abort.current === ctl) {
      abort.current = null
      setStreaming(false)
      commit((all) => all.map((m) => (m.id === id && m.streaming ? { ...m, streaming: false } : m)))
    }
  }, [commit, patch, persist, service])

  const send = useCallback((text) => {
    if (abort.current) return false // one answer at a time
    const v = validateInput(text)
    if (!v.ok) { setNotice(v.error); return false }
    const history = list.current.filter((m) => !m.error) // a failed turn is not part of the conversation
    run([...history, { id: nextId(), role: 'user', content: v.text }])
    return true
  }, [run])

  const retry = useCallback(() => {
    if (abort.current) return false
    const all = list.current
    const last = all[all.length - 1]
    if (!last || last.role !== 'assistant' || !last.error) return false
    const history = all.slice(0, -1)
    if (!history.length || history[history.length - 1].role !== 'user') return false
    run(history)
    return true
  }, [run])

  const stop = useCallback(() => {
    const ctl = abort.current
    if (!ctl) return
    ctl.abort()
    abort.current = null
    setStreaming(false)
    // keep the partial answer; an answer that never started leaves nothing behind
    commit((all) => all
      .filter((m) => !(m.streaming && !m.content))
      .map((m) => (m.streaming ? { ...m, streaming: false, stopped: true } : m)))
    persist()
  }, [commit, persist])

  const reset = useCallback(() => {
    abort.current?.abort()
    abort.current = null
    setStreaming(false)
    setNotice(null)
    commit([])
    persist()
  }, [commit, persist])

  const setIncludeProfile = useCallback((v) => {
    setIncludeProfileState(!!v)
    saveIncludeProfile(live.current.userId, !!v, storage)
  }, [storage])

  const refreshStatus = useCallback(async () => {
    try {
      const s = await service.status()
      if (s?.mode === 'AI' || s?.mode === 'BASIC') setMode(s.mode)
      if (Number.isFinite(Number(s?.dailyLimit))) setUsage({ dailyLimit: Number(s.dailyLimit), usedToday: Number(s.usedToday) || 0 })
    } catch { /* the badge simply stays unknown until the first answer says which mode it is */ }
  }, [service])

  const last = messages[messages.length - 1]
  return {
    messages, streaming, mode, usage, notice, includeProfile,
    canRetry: !streaming && !!last && last.role === 'assistant' && !!last.error,
    send, retry, stop, reset, setIncludeProfile, refreshStatus, clearNotice: () => setNotice(null),
  }
}
