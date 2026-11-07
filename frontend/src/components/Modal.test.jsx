import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import Modal, { ConfirmDialog } from './Modal'
import FormModal from './FormModal'

describe('Modal', () => {
  it('renders nothing while closed', () => {
    render(<Modal open={false} onClose={() => {}} title="Hidden">body</Modal>)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('renders into document.body, outside the animated page, so the overlay covers the whole screen', () => {
    // The page content is animated with a transform; a fixed element inside it would be sized to that box, not the screen.
    const { container } = render(<div style={{ transform: 'translateY(0)' }}><Modal open onClose={() => {}} title="Add project">body</Modal></div>)
    const dialog = screen.getByRole('dialog', { name: 'Add project' })
    expect(container).not.toContainElement(dialog)
    expect(document.body).toContainElement(dialog)
    expect(dialog.parentElement.parentElement).toBe(document.body)
    expect(dialog.parentElement).toHaveClass('fixed', 'inset-0')
  })

  it('keeps the dialog within the screen and scrolls only the body, so the header and Save stay reachable', () => {
    render(
      <FormModal open onClose={() => {}} title="Add project" formId="f">
        <form id="f"><input aria-label="Title" /></form>
      </FormModal>,
    )
    const dialog = screen.getByRole('dialog', { name: 'Add project' })
    expect(dialog).toHaveClass('max-h-full', 'flex-col')
    const body = screen.getByLabelText('Title').closest('form').parentElement
    expect(body).toHaveClass('overflow-y-auto')
    // The title, close button and footer buttons are outside the scrolling part.
    for (const el of [screen.getByRole('heading', { name: 'Add project' }), screen.getByRole('button', { name: 'Close dialog' }),
      screen.getByRole('button', { name: 'Save' }), screen.getByRole('button', { name: 'Cancel' })]) {
      expect(body).not.toContainElement(el)
      expect(dialog).toContainElement(el)
    }
  })

  it('locks page scrolling while open and restores it afterwards', () => {
    document.body.style.overflow = 'auto'
    const { rerender } = render(<Modal open onClose={() => {}} title="T">x</Modal>)
    expect(document.body.style.overflow).toBe('hidden')
    rerender(<Modal open={false} onClose={() => {}} title="T">x</Modal>)
    expect(document.body.style.overflow).toBe('auto')
    document.body.style.overflow = ''
  })

  it('restores scrolling when it is unmounted while open', () => {
    document.body.style.overflow = ''
    const { unmount } = render(<Modal open onClose={() => {}} title="T">x</Modal>)
    expect(document.body.style.overflow).toBe('hidden')
    unmount()
    expect(document.body.style.overflow).toBe('')
  })

  it('closes on Escape, on the close button and on a backdrop click', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<Modal open onClose={onClose} title="T">x</Modal>)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Close dialog' }))
    expect(onClose).toHaveBeenCalledTimes(2)
    await user.click(screen.getByRole('dialog').previousElementSibling)
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  it('does not close when the dialog itself is clicked', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<Modal open onClose={onClose} title="T"><p>inside</p></Modal>)
    await user.click(screen.getByText('inside'))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('moves focus into the dialog when it opens', () => {
    render(<Modal open onClose={() => {}} title="T">x</Modal>)
    expect(screen.getByRole('dialog')).toHaveFocus()
  })

  it('works when opened from inside a page, and a form inside it still submits from the footer button', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn((e) => e.preventDefault())
    function Page() {
      const [open, setOpen] = useState(false)
      return (
        <main>
          <button onClick={() => setOpen(true)}>Add project</button>
          <FormModal open={open} onClose={() => setOpen(false)} title="New project" formId="p">
            <form id="p" onSubmit={onSubmit}><input aria-label="Title" /></form>
          </FormModal>
        </main>
      )
    }
    render(<Page />)
    await user.click(screen.getByRole('button', { name: 'Add project' }))
    const dialog = await screen.findByRole('dialog', { name: 'New project' })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('ConfirmDialog', () => {
  it('shows the message and confirms or cancels', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    const onClose = vi.fn()
    render(<ConfirmDialog open danger title="Delete?" message="This is permanent." confirmLabel="Delete" onConfirm={onConfirm} onClose={onClose} />)
    const dialog = screen.getByRole('dialog', { name: 'Delete?' })
    expect(within(dialog).getByText('This is permanent.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
