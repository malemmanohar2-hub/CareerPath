import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import Button from './Button'

/**
 * Accessible modal: Escape closes, focus moves into the dialog, backdrop click closes.
 *
 * Two layout rules keep long forms usable:
 * - It renders into document.body. Page content is animated with a CSS transform, and a transformed
 *   ancestor becomes the containing block for `position: fixed`, which would shrink the overlay to the
 *   page content instead of the screen.
 * - The dialog never grows taller than the screen. The header and footer stay put and only the body scrolls,
 *   so the title, the close button and the Save button are always reachable.
 */
export default function Modal({ open, onClose, title, children, footer, size = 'md' }) {
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    ref.current?.focus()
    // Stop the page behind from scrolling while the dialog is open. Hiding the scrollbar would widen the page and make
    // everything behind the dialog jump sideways, so its width is kept as padding.
    const { overflow, paddingRight } = document.body.style
    const scrollbar = document.documentElement.clientWidth > 0 ? window.innerWidth - document.documentElement.clientWidth : 0
    document.body.style.overflow = 'hidden'
    if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar + (parseFloat(getComputedStyle(document.body).paddingRight) || 0)}px`
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      document.body.style.paddingRight = paddingRight
    }
  }, [open, onClose])

  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-navy-950/50" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`card relative flex max-h-full w-full flex-col outline-none ${size === 'xl' ? 'h-[90vh] max-w-4xl' : 'max-w-md'}`}
      >
        {/* Spacing matches the original single p-6 card: 24px edges, 12px under the title, 24px above the buttons.
            The body's 4px of vertical padding keeps focus rings from being clipped by its scroll area. */}
        <div className="flex shrink-0 items-start justify-between gap-4 px-6 pb-2 pt-6">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close dialog" className="text-slate-500 hover:text-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-1 text-sm text-slate-600">{children}</div>
        {footer
          ? <div className="flex shrink-0 justify-end gap-2 px-6 pb-6 pt-5">{footer}</div>
          : <div className="h-5 shrink-0" aria-hidden />}
      </div>
    </div>,
    document.body,
  )
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', danger = false, loading = false, onConfirm, onClose }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
        </>
      )}
    >
      {message}
    </Modal>
  )
}
