import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import EligibilityPanel from './EligibilityPanel'

const result = (status, checks, extra = {}) => ({ status, checks, skillMatchPercent: 60, missingRequiredSkills: [], missingPreferredSkills: [], ...extra })

describe('EligibilityPanel', () => {
  it('shows the server verdict and the reason for every rule', () => {
    render(<EligibilityPanel eligibility={result('NOT_ELIGIBLE', [
      { code: 'CGPA', label: 'Minimum CGPA', state: 'FAIL', detail: 'Your CGPA 7.2 is below the required 8.0' },
      { code: 'BACKLOGS', label: 'Active backlogs', state: 'PASS', detail: '0 active (maximum 0)' },
      { code: 'ENROLLMENT', label: 'Enrolment verified', state: 'UNKNOWN', detail: 'Not verified yet' },
    ])} />)
    expect(screen.getByText('Not eligible')).toBeInTheDocument()
    expect(screen.getByText('Your CGPA 7.2 is below the required 8.0')).toBeInTheDocument()
    expect(screen.getByText('0 active (maximum 0)')).toBeInTheDocument()
    expect(screen.getByText('(Not met)')).toBeInTheDocument()
    expect(screen.getByText('(Met)')).toBeInTheDocument()
    expect(screen.getByText('(Not verified)')).toBeInTheDocument()
  })

  it.each([
    ['ELIGIBLE', 'Eligible'],
    ['NOT_VERIFIED', 'Not yet verified'],
  ])('labels the %s verdict', (status, label) => {
    render(<EligibilityPanel eligibility={result(status, [])} />)
    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('explains that skill match is advisory and lists nice-to-have skills', () => {
    render(<EligibilityPanel eligibility={result('ELIGIBLE', [], { missingPreferredSkills: ['Docker', 'Kafka'] })} />)
    expect(screen.getByText(/advisory only/)).toBeInTheDocument()
    expect(screen.getByText(/Docker, Kafka/)).toBeInTheDocument()
  })
})
