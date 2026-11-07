import { render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import ResumePreview from './ResumePreview'
import { emptyDraft, newProject, normaliseDraft } from '../../utils/resumeDraft'

const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ')

const draft = (over = {}) => normaliseDraft({
  template: 'classic',
  personal: { fullName: 'Asha Rao', headline: 'Backend developer', email: 'asha@college.edu', phone: '9876543210', location: 'Pune', links: [{ label: 'GitHub', url: 'https://github.com/asha' }] },
  summary: words(30),
  education: [{ institution: 'Demo Institute', degree: 'B.Tech', field: 'IT', startYear: '2022', endYear: '2026', grade: '8.4 CGPA' }],
  skills: [{ category: 'Languages', items: ['Java', 'Python'] }, { category: 'Tools', items: ['Git', 'Docker'] }],
  projects: [{ name: 'CampusHire', tech: 'Spring, React', link: 'https://example.com/p', bullets: ['Built a placement portal used by 500 students'] }],
  experience: [{ company: 'Acme', role: 'Intern', start: 'May 2025', end: 'Jul 2025', bullets: ['Cut report time by 30%'] }],
  certifications: [{ name: 'AWS Cloud Practitioner', issuer: 'Amazon', year: '2025' }],
  achievements: ['Smart India Hackathon finalist'],
  ...over,
})

const CONTENT = ['Asha Rao', 'Backend developer', 'asha@college.edu', '9876543210', 'Pune', 'github.com/asha', 'Demo Institute', 'B.Tech, IT', '2022 – 2026', '8.4 CGPA',
  'Languages', 'Java', 'Docker', 'CampusHire', 'Spring, React', 'Built a placement portal used by 500 students', 'Intern', 'Acme', 'May 2025 – Jul 2025',
  'Cut report time by 30%', 'AWS Cloud Practitioner', 'Amazon', 'Smart India Hackathon finalist']

const restore = []
afterEach(() => { while (restore.length) restore.pop()() })
const fakeLayout = (width, height) => {
  const w = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')
  const h = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')
  Object.defineProperty(Element.prototype, 'clientWidth', { configurable: true, get: () => width })
  Object.defineProperty(Element.prototype, 'scrollHeight', { configurable: true, get: () => height })
  restore.push(() => { Object.defineProperty(Element.prototype, 'clientWidth', w); Object.defineProperty(Element.prototype, 'scrollHeight', h) })
}

describe('ResumePreview', () => {
  it.each(['classic', 'modern', 'compact'])('shows all of the content in the %s template', (template) => {
    render(<ResumePreview draft={draft()} template={template} />)
    const sheet = screen.getByRole('article', { name: 'Resume preview' })
    expect(sheet).toHaveAttribute('data-template', template)
    expect(sheet).toHaveClass(`rs-${template}`)
    for (const bit of CONTENT) expect(sheet, bit).toHaveTextContent(bit)
    for (const h of ['Summary', 'Education', 'Skills', 'Projects', 'Experience', 'Certifications', 'Achievements']) expect(within(sheet).getByRole('heading', { name: h, level: 3 })).toBeInTheDocument()
  })

  it('uses the draft\'s own template when none is given, and falls back to classic', () => {
    const { rerender } = render(<ResumePreview draft={draft({ template: 'modern' })} />)
    expect(screen.getByRole('article')).toHaveAttribute('data-template', 'modern')
    rerender(<ResumePreview draft={draft()} template="weird" />)
    expect(screen.getByRole('article')).toHaveAttribute('data-template', 'classic')
  })

  it('really differs between templates: chips for modern, separators for the others', () => {
    const { rerender } = render(<ResumePreview draft={draft()} template="modern" />)
    expect(screen.getAllByRole('listitem').filter((li) => li.closest('.rs-chips')).map((li) => li.textContent)).toEqual(['Java', 'Python', 'Git', 'Docker'])
    rerender(<ResumePreview draft={draft()} template="classic" />)
    expect(document.querySelector('.rs-chips')).toBeNull()
    expect(screen.getByText('Java, Python')).toBeInTheDocument()
    rerender(<ResumePreview draft={draft()} template="compact" />)
    expect(screen.getByText('Java · Python')).toBeInTheDocument()
  })

  it('is plain single-column text: no tables, images or links', () => {
    for (const template of ['classic', 'modern', 'compact']) {
      const { container, unmount } = render(<ResumePreview draft={draft()} template={template} />)
      expect(container.querySelector('table, img, a, svg, canvas')).toBeNull()
      unmount()
    }
  })

  it('draws what will be saved: rows with nothing in them are left out, HTML is just text', () => {
    const d = draft()
    d.projects.push(newProject())
    d.personal.fullName = 'Asha <img src=x onerror=alert(1)> Rao'
    render(<ResumePreview draft={d} />)
    const sheet = screen.getByRole('article')
    expect(sheet.querySelectorAll('.rs-entry-title')).toHaveLength(['B.Tech, IT', 'CampusHire', 'Intern', 'AWS Cloud Practitioner'].length)
    expect(sheet.querySelector('img')).toBeNull()
    expect(sheet).toHaveTextContent('Asha img src=x onerror=alert(1) Rao')
  })

  it('shows a placeholder for an empty draft, with no page hint', () => {
    render(<ResumePreview draft={emptyDraft()} />)
    expect(screen.getByText('Your Name')).toBeInTheDocument()
    expect(screen.getByText(/Start typing/)).toBeInTheDocument()
    expect(screen.queryByText(/longer than one page/)).not.toBeInTheDocument()
  })

  it('has no page divider or hint for a short resume', () => {
    render(<ResumePreview draft={draft()} />)
    expect(screen.queryByText('Page 2')).not.toBeInTheDocument()
    expect(screen.queryByText(/longer than one page/)).not.toBeInTheDocument()
  })

  it('marks "Page 2" and warns when the content is longer than one page (estimated when there is no layout)', () => {
    const long = draft({
      projects: Array.from({ length: 9 }, (_, i) => ({ name: `Project ${i}`, tech: 'Java', bullets: Array.from({ length: 6 }, () => 'Implemented a feature that did something quite useful for many users in production. '.repeat(2)) })),
    })
    render(<ResumePreview draft={long} />)
    expect(screen.getByText('Page 2')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Your resume is longer than one page')
  })

  it('uses the measured height when the browser can give it', () => {
    fakeLayout(800, 2000) // 800 wide: a page is about 1131 tall, so this is two pages
    render(<ResumePreview draft={draft()} />)
    expect(screen.getByText('Page 2')).toBeInTheDocument()
    expect(screen.queryByText('Page 3')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('2 pages')
  })

  it('treats a sheet that exactly fits one page as one page', () => {
    fakeLayout(800, Math.round(800 * (297 / 210)))
    render(<ResumePreview draft={draft()} />)
    expect(screen.queryByText('Page 2')).not.toBeInTheDocument()
  })

  it('can hide the hint (the print copy)', () => {
    fakeLayout(800, 2000)
    render(<ResumePreview draft={draft()} hints={false} />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
