import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import useAssistant from '../../hooks/useAssistant'
import { pageForPath } from '../../utils/assistant'

/**
 * Open/close state and the conversation of the CampusHire Assistant, shared by the launcher, the panel, the dashboard card and
 * the command palette. It only does anything for students: for every other role (and outside the provider, as in a page
 * test) the context is "disabled" and open() is a harmless no-op.
 *
 * Keyboard: Ctrl+/ (Cmd+/ on a Mac) or Alt+A toggles the panel.
 */
const DISABLED = Object.freeze({ enabled: false, isOpen: false, page: 'other', open: () => {}, close: () => {}, toggle: () => {} })
const AssistantContext = createContext(DISABLED)
const ChatContext = createContext(null) // the conversation changes with every streamed fragment, so it lives apart from the open/close state

function EnabledProvider({ user, service, children }) {
  const { pathname } = useLocation()
  const page = pageForPath(pathname)
  const chat = useAssistant({ userId: user.id ?? user.email ?? 'student', page, service })
  const [isOpen, setOpen] = useState(false)
  const { refreshStatus, send } = chat

  /** Opens the panel; with a question, also sends it. */
  const open = useCallback((question) => {
    setOpen(true)
    if (typeof question === 'string' && question.trim()) send(question)
  }, [send])
  const close = useCallback(() => setOpen(false), [])
  const toggle = useCallback(() => setOpen((o) => !o), [])

  useEffect(() => { if (isOpen) refreshStatus() }, [isOpen, refreshStatus])

  useEffect(() => {
    const onKey = (e) => {
      const slash = (e.ctrlKey || e.metaKey) && !e.altKey && e.key === '/'
      const alt = e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.code === 'KeyA' || e.key.toLowerCase() === 'a')
      if (slash || alt) { e.preventDefault(); setOpen((o) => !o) }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const value = useMemo(() => ({ enabled: true, isOpen, page, open, close, toggle }), [isOpen, page, open, close, toggle])
  return (
    <AssistantContext.Provider value={value}>
      <ChatContext.Provider value={chat}>{children}</ChatContext.Provider>
    </AssistantContext.Provider>
  )
}

export function AssistantProvider({ children, service }) {
  const { user } = useAuth()
  if (user?.role !== 'STUDENT') return <AssistantContext.Provider value={DISABLED}>{children}</AssistantContext.Provider>
  return <EnabledProvider user={user} service={service}>{children}</EnabledProvider>
}

/** { enabled, isOpen, page, open(question?), close(), toggle() } */
export function useAssistantPanel() {
  return useContext(AssistantContext)
}

/** The conversation (see hooks/useAssistant.js); null when the assistant is not available. */
export function useAssistantChat() {
  return useContext(ChatContext)
}
