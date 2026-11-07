import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import CallControls from './CallControls'
import VideoTile from './VideoTile'

const props = (over = {}) => ({
  micOn: true, camOn: true, sharing: false, hasMic: true, hasCam: true, canShare: true,
  onToggleMic: vi.fn(), onToggleCam: vi.fn(), onToggleShare: vi.fn(), onLeave: vi.fn(), ...over,
})

describe('CallControls', () => {
  it('is a labelled toolbar of buttons that state whether they are on', () => {
    render(<CallControls {...props({ camOn: false })} />)
    expect(screen.getByRole('toolbar', { name: 'Call controls' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Microphone' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Camera' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Share screen' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Hang up' })).toBeInTheDocument()
  })

  it('calls the handlers, and works from the keyboard', async () => {
    const user = userEvent.setup()
    const p = props()
    render(<CallControls {...p} />)
    await user.tab()
    expect(screen.getByRole('button', { name: 'Microphone' })).toHaveFocus()
    await user.keyboard('{Enter}')
    await user.tab()
    await user.keyboard(' ')
    await user.tab()
    await user.keyboard('{Enter}')
    await user.tab()
    await user.keyboard('{Enter}')
    expect(p.onToggleMic).toHaveBeenCalledTimes(1)
    expect(p.onToggleCam).toHaveBeenCalledTimes(1)
    expect(p.onToggleShare).toHaveBeenCalledTimes(1)
    expect(p.onLeave).toHaveBeenCalledTimes(1)
  })

  it('disables what the person has no device for, or cannot do', () => {
    render(<CallControls {...props({ hasMic: false, hasCam: false, canShare: false })} />)
    expect(screen.getByRole('button', { name: 'Microphone' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Camera' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Share screen' })).toBeDisabled()
  })

  it('keeps Stop sharing available while sharing even if canShare turned false', () => {
    render(<CallControls {...props({ sharing: true, canShare: false })} />)
    expect(screen.getByRole('button', { name: 'Share screen' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Share screen' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('leaves out share and hang up when they are not given (the lobby)', () => {
    render(<CallControls micOn camOn hasMic hasCam onToggleMic={() => {}} onToggleCam={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Share screen' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Hang up' })).not.toBeInTheDocument()
  })
})

describe('VideoTile', () => {
  it('shows initials and the reason while there is no picture', () => {
    render(<VideoTile name="Ananya Iyer" offText="Ananya Iyer has not joined yet" />)
    expect(screen.getByText('AI')).toBeInTheDocument()
    expect(screen.getByText('Ananya Iyer has not joined yet')).toBeInTheDocument()
  })

  it('attaches the stream to its video element, muted for the local tile, and keeps the element when the camera is off', () => {
    const stream = { id: 's' }
    render(<VideoTile stream={stream} name="Me" label="You" muted mirrored off />)
    const video = screen.getByLabelText('You')
    expect(video.srcObject).toBe(stream)
    expect(video.muted).toBe(true)
    expect(screen.getByText('Camera is off')).toBeInTheDocument()
  })

  it('marks a muted microphone', () => {
    render(<VideoTile name="Me" label="You" micOff />)
    expect(screen.getByLabelText('Microphone off')).toBeInTheDocument()
  })
})
