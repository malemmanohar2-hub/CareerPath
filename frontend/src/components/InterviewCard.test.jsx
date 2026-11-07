import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import InterviewCard from './InterviewCard'

vi.mock('../context/ToastContext', () => ({ useToast: () => ({ success: () => {}, error: () => {}, info: () => {} }) }))

const iv = (over = {}) => ({
  id: 4, jobTitle: 'Backend Engineer', companyName: 'Acme', studentName: 'Asha Rao', roundType: 'HR', scheduledStart: '2026-11-12T09:00:00Z', scheduledEnd: '2026-11-12T10:00:00Z',
  mode: 'ONSITE', location: 'Block A', status: 'SCHEDULED', feedback: [], ...over,
})
const renderCard = (props) => render(<MemoryRouter><InterviewCard audience="student" {...props} /></MemoryRouter>)

describe('InterviewCard: Add to calendar', () => {
  it.each(['student', 'recruiter', 'admin'])('offers it to a %s', (audience) => {
    renderCard({ interview: iv(), audience })
    expect(screen.getByRole('button', { name: 'Add to calendar' })).toBeInTheDocument()
  })

  it.each(['SCHEDULED', 'RESCHEDULED', 'RESCHEDULE_REQUESTED', 'COMPLETED', 'NO_SHOW'])('is offered for a %s interview', (status) => {
    renderCard({ interview: iv({ status }) })
    expect(screen.getByRole('button', { name: 'Add to calendar' })).toBeInTheDocument()
  })

  it('is not offered for a cancelled interview', () => {
    renderCard({ interview: iv({ status: 'CANCELLED' }) })
    expect(screen.queryByRole('button', { name: 'Add to calendar' })).not.toBeInTheDocument()
  })

  it('sits beside the page actions', () => {
    renderCard({ interview: iv(), actions: <button type="button">Request reschedule</button> })
    expect(screen.getByRole('button', { name: 'Request reschedule' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add to calendar' })).toBeInTheDocument()
  })
})
