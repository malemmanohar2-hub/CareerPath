import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { estimatePages, sanitizeDraft, TEMPLATES } from '../../utils/resumeDraft'

const range = (a, b) => [a, b].filter(Boolean).join(' – ')
const shortUrl = (u) => String(u || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')

function Bullets({ items }) {
  if (!items?.length) return null
  return <ul className="rs-bullets">{items.map((b, i) => <li key={i}>{b}</li>)}</ul>
}

function Entry({ title, sub, meta, bullets }) {
  return (
    <div className="rs-entry">
      <div className="rs-entry-head">
        <div className="rs-entry-main">{title && <b className="rs-entry-title">{title}</b>}{sub && <span className="rs-entry-sub">{sub}</span>}</div>
        {meta && <div className="rs-entry-meta">{meta}</div>}
      </div>
      <Bullets items={bullets} />
    </div>
  )
}

function Section({ title, children }) {
  return <section className="rs-section"><h3 className="rs-h">{title}</h3>{children}</section>
}

/**
 * A4 resume, drawn from the draft. Pure and presentational: the same component fills the on-screen preview and the print copy.
 *
 * Three real designs share one single-column, ATS-friendly structure (plain text in reading order, no tables, no images):
 *   classic: centred serif heading, ruled sections · modern: navy header band, accent headings, skill chips · compact: dense small type.
 * The sheet is 210:297 and scales to its container (everything is sized in `em` from a container-width unit), so it looks the same
 * from a phone to a desktop and prints at exactly A4. When the content is taller than one page a "Page 2" divider marks where
 * the break will fall and a hint says so. What is drawn is what is saved and published (utils/resumeDraft sanitizeDraft).
 */
export default function ResumePreview({ draft, template, className = '', hints = true, label = 'Resume preview' }) {
  const id = TEMPLATES.some((t) => t.id === (template || draft?.template)) ? (template || draft.template) : 'classic'
  const d = useMemo(() => sanitizeDraft(draft || {}), [draft])
  const sheet = useRef(null)
  const [measured, setMeasured] = useState(null)

  // real height when the browser can tell us; the text-length estimate when it cannot (no layout yet, hidden tab, tests)
  useLayoutEffect(() => {
    const el = sheet.current
    if (!el) return undefined
    const measure = () => {
      const w = el.clientWidth
      setMeasured(w > 0 && el.scrollHeight > 0 ? Math.max(1, Math.ceil(el.scrollHeight / (w * (297 / 210)) - 0.02)) : null)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [d, id])

  const pages = Math.min(measured ?? estimatePages(d, id), 6)
  const p = d.personal
  const contact = [p.email, p.phone, p.location, ...p.links.map((l) => (l.label && l.label !== shortUrl(l.url) ? `${l.label}: ${shortUrl(l.url)}` : shortUrl(l.url)))].filter(Boolean)
  const blank = !p.fullName

  return (
    <div className={`rs-wrap ${className}`}>
      <div className="rs-frame">
        <article ref={sheet} className={`rs-sheet rs-${id}`} aria-label={label} data-template={id}>
          <header className="rs-head">
            <h2 className={`rs-name ${blank ? 'rs-placeholder' : ''}`}>{p.fullName || 'Your Name'}</h2>
            {p.headline && <p className="rs-headline">{p.headline}</p>}
            {contact.length > 0 && <p className="rs-contact">{contact.map((c, i) => <span key={i}>{c}</span>)}</p>}
          </header>

          {d.summary && <Section title="Summary"><p className="rs-summary">{d.summary}</p></Section>}

          {d.education.length > 0 && (
            <Section title="Education">
              {d.education.map((e, i) => (
                <Entry key={i} title={[e.degree, e.field].filter(Boolean).join(', ') || e.institution} sub={e.degree || e.field ? e.institution : ''}
                  meta={[range(e.startYear, e.endYear), e.grade].filter(Boolean).join(' · ')} />
              ))}
            </Section>
          )}

          {d.skills.length > 0 && (
            <Section title="Skills">
              <div className="rs-skills">
                {d.skills.map((g, i) => (
                  <div className="rs-skill" key={i}>
                    {g.category && <b className="rs-skill-cat">{g.category}</b>}
                    {id === 'modern'
                      ? <ul className="rs-chips">{g.items.map((s) => <li key={s}>{s}</li>)}</ul>
                      : <span className="rs-skill-items">{g.items.join(id === 'compact' ? ' · ' : ', ')}</span>}
                  </div>
                ))}
              </div>
            </Section>
          )}

          {d.projects.length > 0 && (
            <Section title="Projects">
              {d.projects.map((x, i) => <Entry key={i} title={x.name} sub={x.tech} meta={shortUrl(x.link)} bullets={x.bullets} />)}
            </Section>
          )}

          {d.experience.length > 0 && (
            <Section title="Experience">
              {d.experience.map((x, i) => <Entry key={i} title={x.role || x.company} sub={x.role ? x.company : ''} meta={range(x.start, x.end)} bullets={x.bullets} />)}
            </Section>
          )}

          {d.certifications.length > 0 && (
            <Section title="Certifications">
              {d.certifications.map((c, i) => <Entry key={i} title={c.name} sub={c.issuer} meta={c.year} />)}
            </Section>
          )}

          {d.achievements.length > 0 && <Section title="Achievements"><Bullets items={d.achievements} /></Section>}

          {blank && d.education.length === 0 && !d.summary && (
            <p className="rs-empty">Start typing on the left and your resume appears here.</p>
          )}

          {Array.from({ length: pages - 1 }, (_, k) => (
            <div key={k} className="rs-pagebreak" style={{ '--n': k + 1 }} aria-hidden="true"><span>Page {k + 2}</span></div>
          ))}
        </article>
      </div>
      {hints && pages > 1 && (
        <p className="rs-hint no-print" role="status">
          Your resume is longer than one page ({pages} pages). Recruiters prefer one page for freshers: tighten the summary, keep your strongest bullets, or try the Compact template.
        </p>
      )}
    </div>
  )
}
