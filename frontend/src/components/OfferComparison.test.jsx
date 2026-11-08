import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import OfferComparison from './OfferComparison'
import { formatDate } from '../utils/files'

const hours = (n) => new Date(Date.now() + n * 3600000 + 600000).toISOString() // plus ten minutes so rounding never tips a day or hour
const offer = (over = {}) => ({
  id: 1, companyName: 'Acme Corp', designation: 'Software Engineer', jobTitle: 'Backend Engineer', packageLpa: 8.5, joiningDate: '2027-01-15',
  location: 'Hyderabad', terms: 'Probation of six months.', status: 'PUBLISHED', validUntil: hours(24 * 6), allowedActions: ['ACCEPT', 'DECLINE'], ...over,
})
const trio = () => [
  offer({ id: 1, companyName: 'Acme Corp', packageLpa: 8.5, validUntil: hours(24 * 6), joiningDate: '2027-02-01' }),
  offer({ id: 2, companyName: 'Beta Labs', designation: 'Data Analyst', jobTitle: 'Analyst', packageLpa: 12, validUntil: hours(24 * 3), joiningDate: '2027-01-10', location: 'Pune' }),
  offer({ id: 3, companyName: 'Gamma Works', designation: 'QA Engineer', jobTitle: 'Tester', packageLpa: 6, validUntil: hours(30), joiningDate: null, location: null, terms: null }),
]
const setup = (props = {}) => {
  const onAnswer = vi.fn()
  const onClose = vi.fn()
  render(<OfferComparison offers={trio()} userId={5} onAnswer={onAnswer} onClose={onClose} {...props} />)
  return { onAnswer, onClose, user: userEvent.setup() }
}
const slide = (name, value) => fireEvent.change(screen.getByRole('slider', { name }), { target: { value: String(value) } })
const table = () => screen.getByRole('table')
const col = (name) => within(table()).getByRole('columnheader', { name: new RegExp(name) })

beforeEach(() => { try { localStorage.clear() } catch { /* ignore */ } })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('OfferComparison table', () => {
  it('shows each offer\'s company, role, package, location, joining date, deadline and terms side by side', () => {
    setup()
    expect(within(table()).getAllByRole('columnheader')).toHaveLength(4) // blank corner + 3 offers
    expect(col('Acme Corp')).toBeInTheDocument()
    const row = (name) => within(within(table()).getByRole('rowheader', { name: new RegExp(name) }).closest('tr'))
    expect(row('Package').getByText('8.5 LPA')).toBeInTheDocument()
    expect(row('Package').getByText('12 LPA')).toBeInTheDocument()
    expect(row('Location').getByText('Hyderabad')).toBeInTheDocument()
    expect(row('Location').getByText('Pune')).toBeInTheDocument()
    expect(row('Role').getByText('Data Analyst')).toBeInTheDocument()
    expect(row('Joining date').getAllByText(/2027/)).toHaveLength(2)
    expect(row('Respond by').getByText('6 days left')).toBeInTheDocument()
    expect(row('Terms and notes').getAllByText('Probation of six months.')).toHaveLength(2)
  })

  it('uses "to be confirmed", "no deadline" and "none given" instead of blanks', () => {
    setup({ offers: [offer({ id: 1, joiningDate: null, location: null, validUntil: null, terms: null }), offer({ id: 2, companyName: 'B' })] })
    expect(within(table()).getAllByText('To be confirmed')).toHaveLength(2)
    expect(within(table()).getByText('No deadline')).toBeInTheDocument()
    expect(within(table()).getByText('None given')).toBeInTheDocument()
  })

  it('marks the best value in a row with words, not just colour', () => {
    setup()
    const t = within(table())
    const highest = t.getByText('Highest package')
    expect(highest.closest('td')).toHaveTextContent('12 LPA')
    expect(t.getByText('Earliest start').closest('td')).toHaveTextContent(formatDate('2027-01-10'))
    expect(t.getAllByText('Highest package')).toHaveLength(1)
    // Gamma Works closes in 30 hours: flagged as urgent
    expect(t.getByText('Urgent: under 48 hours').closest('td')).toHaveTextContent('30 hours left')
  })

  it('flags the deadline that comes first when nothing is urgent', () => {
    setup({ offers: [offer({ id: 1, validUntil: hours(24 * 5) }), offer({ id: 2, companyName: 'B', validUntil: hours(24 * 9) })] })
    expect(within(table()).getByText('Closes first').closest('td')).toHaveTextContent('5 days left')
    expect(within(table()).queryByText(/Urgent/)).not.toBeInTheDocument()
  })

  it('shows no "best" badge when the values are all the same', () => {
    setup({ offers: [offer({ id: 1 }), offer({ id: 2, companyName: 'B' })] })
    expect(within(table()).queryByText('Highest package')).not.toBeInTheDocument()
    expect(within(table()).queryByText('Earliest start')).not.toBeInTheDocument()
  })

  it('shows the work mode row only when an offer says something about it', () => {
    setup()
    expect(within(table()).queryByRole('rowheader', { name: /Work mode/ })).not.toBeInTheDocument()
    cleanup()
    setup({ offers: [offer({ id: 1, location: 'Remote' }), offer({ id: 2, companyName: 'B', terms: 'Hybrid: 3 days in the office' }), offer({ id: 3, companyName: 'C' })] })
    const row = within(within(table()).getByRole('rowheader', { name: /Work mode/ }).closest('tr'))
    expect(row.getByText('Remote')).toBeInTheDocument()
    expect(row.getByText('Hybrid')).toBeInTheDocument()
    expect(row.getByText('Not stated')).toBeInTheDocument()
  })

  it('scrolls inside its own labelled, keyboard-reachable region', () => {
    setup()
    const region = screen.getByRole('region', { name: /Offer comparison table/ })
    expect(region).toHaveAttribute('tabindex', '0')
    expect(region).toHaveClass('overflow-x-auto')
    expect(region).toContainElement(table())
  })

  it('updates the time left while the page stays open, and turns urgent as the deadline nears', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] })
    setup({ offers: [offer({ id: 1, validUntil: hours(49) }), offer({ id: 2, companyName: 'B', validUntil: hours(24 * 9) })] })
    expect(within(table()).getByText('2 days left')).toBeInTheDocument()
    expect(within(table()).queryByText(/Urgent/)).not.toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(2 * 3600000 + 60000) })
    expect(within(table()).getByText('47 hours left')).toBeInTheDocument()
    expect(within(table()).getByText('Urgent: under 48 hours')).toBeInTheDocument()
  })

  it('drops an offer whose deadline passes while the comparison is open', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] })
    setup({ offers: [offer({ id: 1, validUntil: hours(1) }), offer({ id: 2, companyName: 'B', validUntil: hours(24) }), offer({ id: 3, companyName: 'C', validUntil: hours(48) })] })
    expect(screen.getAllByRole('checkbox')).toHaveLength(3)
    act(() => { vi.advanceTimersByTime(2 * 3600000) })
    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
    expect(within(table()).queryByRole('columnheader', { name: /Acme Corp/ })).not.toBeInTheDocument()
  })
})

describe('OfferComparison choosing offers', () => {
  const five = () => Array.from({ length: 5 }, (_, i) => offer({ id: i + 1, companyName: `Co ${i + 1}`, validUntil: hours(24 * (i + 3)) }))

  it('starts with up to four offers chosen and locks the rest at the limit', async () => {
    const { user } = setup({ offers: five() })
    const boxes = screen.getAllByRole('checkbox')
    expect(boxes.map((b) => b.checked)).toEqual([true, true, true, true, false])
    expect(boxes[4]).toBeDisabled()
    expect(within(table()).getAllByRole('columnheader')).toHaveLength(5)
    await user.click(boxes[0])
    expect(boxes[4]).toBeEnabled()
    await user.click(boxes[4])
    expect(within(table()).getByRole('columnheader', { name: /Co 5/ })).toBeInTheDocument()
    expect(within(table()).queryByRole('columnheader', { name: /Co 1/ })).not.toBeInTheDocument()
  })

  it('never lets the choice drop below two', async () => {
    const { user } = setup({ offers: five().slice(0, 3) })
    const boxes = screen.getAllByRole('checkbox')
    await user.click(boxes[2])
    expect(boxes[0]).toBeDisabled()
    expect(boxes[1]).toBeDisabled()
    expect(screen.getByText(/at least 2/)).toBeInTheDocument()
    expect(boxes[0]).toHaveAccessibleDescription(/chosen/)
  })

  it('works with exactly two offers', () => {
    setup({ offers: five().slice(0, 2) })
    expect(within(table()).getAllByRole('columnheader')).toHaveLength(3)
    expect(screen.getAllByRole('checkbox').every((b) => b.disabled)).toBe(true)
  })

  it('tells apart two offers from one company by their role', () => {
    setup({ offers: [offer({ id: 1, designation: 'Dev' }), offer({ id: 2, designation: 'QA' })] })
    expect(screen.getByRole('combobox', { name: /Acme Corp \(Dev\)/ })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: /Acme Corp \(QA\)/ })).toBeInTheDocument()
  })
})

describe('OfferComparison decision helper', () => {
  it('gives every slider a label, 0-10 range, spoken value and a hint', () => {
    setup()
    for (const name of ['Salary', 'Location', 'Company brand and growth', 'Joining date flexibility']) {
      const s = screen.getByRole('slider', { name })
      expect(s).toHaveAttribute('min', '0')
      expect(s).toHaveAttribute('max', '10')
      expect(s).toHaveAttribute('aria-valuetext', expect.stringMatching(/^\d+ out of 10, /))
      expect(s).toHaveAccessibleDescription(/.+/)
    }
    expect(screen.getByRole('slider', { name: 'Salary' })).toHaveAttribute('aria-valuetext', '7 out of 10, High importance')
    expect(screen.getByText('7 / 10 · High importance')).toBeInTheDocument()
  })

  it('shows the new value in words when it moves', () => {
    setup()
    const s = screen.getByRole('slider', { name: 'Location' })
    slide('Location', 0)
    expect(s).toHaveValue('0')
    expect(s).toHaveAttribute('aria-valuetext', '0 out of 10, Does not matter')
  })

  it('ranks the offers by the priorities and explains the top pick in one line', () => {
    setup()
    const list = screen.getByRole('list', { name: 'Offers ranked by your priorities' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(items[0]).toHaveTextContent('Beta Labs')
    expect(items[0]).toHaveTextContent('#1')
    expect(screen.getByTestId('why')).toHaveTextContent(/^Beta Labs leads on your priorities, mostly because of the highest package \(12 LPA\)/)
    expect(screen.getByText('Top pick')).toBeInTheDocument()
    expect(within(list).getByRole('progressbar', { name: 'Score for Beta Labs' })).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Score for Beta Labs, out of 100' })).toBeInTheDocument() // the ScoreRing
  })

  it('re-ranks when a slider moves', async () => {
    const { user } = setup()
    const rank = () => within(screen.getByRole('list', { name: 'Offers ranked by your priorities' })).getAllByRole('listitem').map((li) => li.textContent.match(/(Acme Corp|Beta Labs|Gamma Works)/)[0])
    expect(rank()[0]).toBe('Beta Labs')
    for (const [name, v] of [['Salary', '0'], ['Location', '0'], ['Joining date flexibility', '0']]) {
      slide(name, v)
      expect(screen.getByRole('slider', { name })).toHaveValue(v)
    }
    await user.selectOptions(screen.getByRole('combobox', { name: /Your rating of Gamma Works/ }), '9')
    expect(rank()[0]).toBe('Gamma Works')
    expect(screen.getByTestId('why')).toHaveTextContent(/your 9\/10 rating/)
  })

  it('uses a preferred city for location', async () => {
    const { user } = setup()
    const first = () => within(screen.getByRole('list', { name: 'Offers ranked by your priorities' })).getAllByRole('listitem')[0].textContent
    expect(first()).toMatch(/Beta Labs/)
    expect(screen.getByText(/Without it every offer counts the same on location/)).toBeInTheDocument()
    await user.type(screen.getByLabelText('Preferred city (optional)'), 'hyderabad')
    expect(first()).toMatch(/Acme Corp/)
    expect(screen.getByTestId('why')).toHaveTextContent(/a location \(Hyderabad\) that matches hyderabad/)
    expect(JSON.parse(localStorage.getItem('campushire.offers.compare.5')).city).toBe('hyderabad')
  })

  it('explains itself when every slider is at zero instead of showing a ranking', () => {
    setup()
    for (const name of ['Salary', 'Location', 'Company brand and growth', 'Joining date flexibility']) {
      slide(name, 0)
    }
    expect(screen.getByText(/Every slider is at 0/)).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Offers ranked by your priorities' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('why')).not.toBeInTheDocument()
  })

  it('shows ties honestly', () => {
    setup({ offers: [offer({ id: 1, companyName: 'Acme' }), offer({ id: 2, companyName: 'Beta' })] })
    expect(screen.getByText('Tied for the top')).toBeInTheDocument()
    expect(screen.getByTestId('why')).toHaveTextContent(/Acme and Beta are tied/)
    expect(screen.getAllByText('(tied)')).toHaveLength(2)
  })

  it('says which facts were guessed at, and is honest that it is not advice', () => {
    setup()
    const list = screen.getByRole('list', { name: 'Offers ranked by your priorities' })
    expect(within(list).getAllByText(/counted as neutral/).length).toBeGreaterThan(0)
    expect(screen.getByText(/thinking aid, not advice/)).toBeInTheDocument()
    expect(screen.getByText(/cannot see growth, culture, the team/)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/NaN/)
  })

  it('has a bar chart of packages with a text alternative', () => {
    setup()
    const chart = screen.getByRole('img', { name: /Packages in LPA: Acme Corp 8.5, Beta Labs 12, Gamma Works 6/ })
    expect(chart).toBeInTheDocument()
    expect(screen.getByText(/Highest package: Beta Labs, 12 LPA/)).toBeInTheDocument()
  })
})

describe('OfferComparison saving', () => {
  it('saves sliders and ratings for the user and restores them next time', async () => {
    const first = setup()
    slide('Salary', 10)
    await first.user.selectOptions(screen.getByRole('combobox', { name: /Your rating of Beta Labs/ }), '8')
    expect(screen.queryByText('Your favourite')).not.toBeInTheDocument() // one rating alone tells nothing apart
    await first.user.selectOptions(screen.getByRole('combobox', { name: /Your rating of Acme Corp/ }), '3')
    const saved = JSON.parse(localStorage.getItem('campushire.offers.compare.5'))
    expect(saved.weights.salary).toBe(10)
    expect(saved.ratings).toEqual({ 1: 3, 2: 8 })

    cleanup()
    setup()
    expect(screen.getByRole('slider', { name: 'Salary' })).toHaveValue('10')
    expect(screen.getByRole('combobox', { name: /Your rating of Beta Labs/ })).toHaveValue('8')
    expect(screen.getByText('Your favourite').closest('td')).toHaveTextContent('Your favourite')
  })

  it('keeps each user\'s settings apart', async () => {
    const first = setup({ userId: 'a' })
    slide('Salary', 10)
    cleanup()
    setup({ userId: 'b' })
    expect(screen.getByRole('slider', { name: 'Salary' })).toHaveValue('7')
  })

  it('still works when storage is unavailable or holds junk', () => {
    localStorage.setItem('campushire.offers.compare.5', '{{{')
    setup()
    expect(screen.getByRole('slider', { name: 'Salary' })).toHaveValue('7')
    cleanup()
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    setup()
    expect(screen.getByRole('slider', { name: 'Salary' })).toHaveValue('7')
    expect(screen.getByTestId('why')).toBeInTheDocument()
  })
})

describe('OfferComparison actions', () => {
  it('hands Accept and Decline back to the page with the offer, so its confirm dialog is used', async () => {
    const { onAnswer, user } = setup()
    await user.click(screen.getByRole('button', { name: 'Accept the offer from Beta Labs' }))
    expect(onAnswer).toHaveBeenLastCalledWith(expect.objectContaining({ id: 2, companyName: 'Beta Labs' }), 'accept')
    await user.click(screen.getByRole('button', { name: 'Decline the offer from Acme Corp' }))
    expect(onAnswer).toHaveBeenLastCalledWith(expect.objectContaining({ id: 1 }), 'decline')
    expect(onAnswer).toHaveBeenCalledTimes(2)
  })

  it('shows no buttons for an offer that cannot be answered', () => {
    setup({ offers: [offer({ id: 1, allowedActions: [] }), offer({ id: 2, companyName: 'B', allowedActions: ['ACCEPT'] })] })
    expect(screen.queryByRole('button', { name: /Accept the offer from Acme Corp/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Accept the offer from B' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Decline the offer from B/ })).not.toBeInTheDocument()
    expect(screen.getByText(/final/)).toBeInTheDocument()
  })

  it('closes from its own button and focuses its heading on open', async () => {
    const { onClose, user } = setup()
    expect(screen.getByRole('heading', { name: 'Compare offers' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Close comparison' }))
    expect(onClose).toHaveBeenCalled()
  })
})
