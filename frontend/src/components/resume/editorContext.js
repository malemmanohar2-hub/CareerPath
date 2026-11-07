import { createContext, useContext } from 'react'

/**
 * What every editor section needs: the draft and the ways to change it.
 *   set(path, value) · add(path, item?) · remove(path, index) · move(path, index, delta, focusKey)
 *   mode: 'AI' | 'BASIC' | null (decides the Improve / Get tips wording) · onMode(mode) · jobId: the job picked for targeting, or null
 */
export const EditorContext = createContext(null)
export const useEditor = () => useContext(EditorContext)
