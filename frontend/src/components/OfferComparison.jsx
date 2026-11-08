import { useEffect, useMemo, useRef, useState } from 'react'
import { Clock, Info, Scale, Trophy, X } from 'lucide-react'
import Avatar from './Avatar'
import Badge from './Badge'
import Button from './Button'
import Alert from './Alert'
import ScoreRing from './ScoreRing'
import { CHART_COLORS, HorizontalBarChart } from './Charts'
import { formatDate } from '../utils/files'
import { formatPackage, offerTimeLeft } from '../utils/dates'
import {
  FACTORS, MAX_COMPARE, MIN_COMPARE, bestValues, explainTopPick, importanceLabel, isOpenOffer, isUrgent, loadSettings, offerLabels, saveSettings,
  scoreOffers, workMode,
} from '../utils/offerCompare'

/** The current time, refreshed so "time left" and "urgent" stay true while the page is open. */
function useNow(everyMs = 30000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(t)
  }, [everyMs])
  return now
}

const RATINGS = Array.from({ length: 11 }, (_, i) => i)

/** A small "best in this row" marker. It always carries words and an icon, never only a colour. */
function Flag({ tone = 'success', icon: Icon = Trophy, children }) {
  return (
    <span className="mt-1.5 block">
      <Badge tone={tone}><Icon className="mr-1 h-3 w-3" aria-hidden="true" />{children}</Badge>
    </span>
  )
}

function Row({ label, children, hint }) {
  return (
    <tr className="border-t border-slate-200 align-top">
      <th scope="row" className="sticky left-0 z-10 w-28 bg-slate-50 px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 sm:w-36 sm:px-4">
        {label}
        {hint && <span className="mt-0.5 block text-[11px] font-normal normal-case tracking-normal text-slate-500">{hint}</span>}
      </th>
      {children}
    </tr>
  )
}

const cell = 'min-w-[10rem] px-3 py-3 text-sm text-navy-900 sm:px-4'

/** A short chart label. Cut names stay unique (the full text is in the chart's text alternative). */
const shorten = (labels) => {
  const seen = new Set()
  return Object.fromEntries(Object.entries(labels).map(([id, full]) => {
    let short = full.length > 16 ? `${full.slice(0, 15).trim()}…` : full
    if (seen.has(short)) short = full
    seen.add(short)
    return [id, short]
  }))
}

/** Which facts of an offer the score had to guess at (only those the student gave weight to). */
const guessed = (row, weights) => FACTORS.filter((f) => weights[f.key] > 0 && row.factors[f.key].missing).map((f) => f.label.toLowerCase())

/**
 * Side-by-side view of the student's open offers with a "decision helper".
 * `offers` are the comparable (open) offers; Accept and Decline hand the offer back through `onAnswer(offer, 'accept' | 'decline')`,
 * so the page's own confirmation dialog and request are used and nothing is duplicated here.
 */
export default function OfferComparison({ offers, userId, onAnswer, onClose }) {
  const now = useNow()
  const [settings, setSettings] = useState(() => loadSettings(userId))
  const [picked, setPicked] = useState(null) // null = the default choice
  const headingRef = useRef(null)

  useEffect(() => { headingRef.current?.focus() }, [])
  useEffect(() => { saveSettings(userId, settings) }, [userId, settings])

  const available = useMemo(() => offers.filter((o) => isOpenOffer(o, now)), [offers, now])
  const ids = useMemo(() => {
    const keep = (picked ?? available.slice(0, MAX_COMPARE).map((o) => o.id)).filter((id) => available.some((o) => o.id === id))
    return keep.length >= MIN_COMPARE ? keep : available.slice(0, MAX_COMPARE).map((o) => o.id)
  }, [picked, available])
  const chosen = available.filter((o) => ids.includes(o.id))
  const labels = offerLabels(chosen)
  const result = scoreOffers(chosen, settings)
  const best = bestValues(chosen, settings.ratings)
  const why = explainTopPick(result, settings)
  const modes = chosen.map(workMode)
  const topPkg = best.package.length ? chosen.find((o) => o.id === best.package[0]) : null

  const toggle = (id) => setPicked(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])
  const setWeight = (key, value) => setSettings((s) => ({ ...s, weights: { ...s.weights, [key]: Number(value) } }))
  const setRating = (id, value) => setSettings((s) => {
    const ratings = { ...s.ratings }
    if (value === '') delete ratings[id]; else ratings[id] = Number(value)
    return { ...s, ratings }
  })

  const short = shorten(labels)
  const chartData = chosen.map((o) => ({ name: short[o.id], value: Number(o.packageLpa) || 0, color: best.package.includes(o.id) ? CHART_COLORS.green : CHART_COLORS.blue }))

  return (
    <section id="offer-compare" aria-labelledby="compare-h" className="card mb-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700"><Scale className="h-5 w-5" aria-hidden="true" /></span>
          <div>
            <h2 id="compare-h" ref={headingRef} tabIndex={-1} className="text-xl font-bold text-navy-900 outline-none">Compare offers</h2>
            <p className="mt-0.5 max-w-2xl text-sm text-slate-500">Line your open offers up side by side, then tell the helper what matters to you. It is a thinking aid, not advice: it only knows what is in the offers and what you tell it.</p>
          </div>
        </div>
        <Button variant="secondary" onClick={onClose}><X className="h-4 w-4" aria-hidden="true" />Close comparison</Button>
      </div>

      <fieldset className="mt-5">
        <legend className="text-sm font-semibold text-navy-900">Choose {MIN_COMPARE} to {MAX_COMPARE} offers to compare</legend>
        <p id="pick-hint" className="mt-0.5 text-xs text-slate-500">
          {ids.length} chosen. {ids.length >= MAX_COMPARE ? `That is the most you can compare, so untick one to swap it.` : ids.length <= MIN_COMPARE ? `You need at least ${MIN_COMPARE} to compare.` : ''}
        </p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {available.map((o) => {
            const on = ids.includes(o.id)
            const locked = on ? ids.length <= MIN_COMPARE : ids.length >= MAX_COMPARE
            return (
              <li key={o.id}>
                <label className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-sky-400 ${on ? 'border-sky-300 bg-sky-50 text-sky-900' : 'border-slate-200 bg-white text-slate-700'} ${locked ? 'cursor-not-allowed opacity-70' : ''}`}>
                  <input type="checkbox" className="h-4 w-4 accent-sky-600" checked={on} disabled={locked} onChange={() => toggle(o.id)} aria-describedby="pick-hint" />
                  <span className="font-medium">{o.companyName}</span>
                  <span className="text-xs text-slate-500">{o.designation} &middot; {formatPackage(o.packageLpa)}</span>
                </label>
              </li>
            )
          })}
        </ul>
      </fieldset>

      {/* The table scrolls inside its own box on a phone, so the page itself never scrolls sideways. */}
      <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200" role="region" aria-label="Offer comparison table, scrolls sideways on small screens" tabIndex={0}>
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">Your {chosen.length} chosen offers side by side. A badge marks the best value in a row.</caption>
          <thead>
            <tr className="bg-slate-50">
              <th scope="col" className="sticky left-0 z-10 w-28 bg-slate-50 px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 sm:w-36 sm:px-4"><span className="sr-only">Detail</span></th>
              {chosen.map((o) => (
                <th key={o.id} scope="col" className={`${cell} bg-slate-50 font-normal`}>
                  <span className="flex items-center gap-2.5">
                    <Avatar name={o.companyName} />
                    <span className="min-w-0"><span className="line-clamp-2 break-words text-base font-semibold text-navy-900">{o.companyName}</span><span className="line-clamp-1 break-words text-xs text-slate-500">{o.designation}</span></span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <Row label="Role">{chosen.map((o) => <td key={o.id} className={cell}>{o.designation}<span className="block text-xs text-slate-500">{o.jobTitle}</span></td>)}</Row>
            <Row label="Package">
              {chosen.map((o) => (
                <td key={o.id} className={cell}>
                  <span className="text-lg font-bold">{formatPackage(o.packageLpa)}</span>
                  {best.package.includes(o.id) && <Flag>Highest package</Flag>}
                </td>
              ))}
            </Row>
            <Row label="Location">{chosen.map((o) => <td key={o.id} className={cell}>{o.location || <span className="text-slate-500">To be confirmed</span>}</td>)}</Row>
            {modes.some(Boolean) && <Row label="Work mode">{chosen.map((o, i) => <td key={o.id} className={cell}>{modes[i] || <span className="text-slate-500">Not stated</span>}</td>)}</Row>}
            <Row label="Joining date">
              {chosen.map((o) => (
                <td key={o.id} className={cell}>
                  {o.joiningDate ? formatDate(o.joiningDate) : <span className="text-slate-500">To be confirmed</span>}
                  {best.joining.includes(o.id) && <Flag icon={Clock}>Earliest start</Flag>}
                </td>
              ))}
            </Row>
            <Row label="Respond by">
              {chosen.map((o) => {
                const urgent = isUrgent(o, now)
                return (
                  <td key={o.id} className={cell}>
                    {o.validUntil ? (
                      <>
                        {formatDate(o.validUntil)}
                        <span className={`block text-xs font-medium ${urgent ? 'text-red-600' : 'text-amber-600'}`}>{offerTimeLeft(o.validUntil, now)}</span>
                      </>
                    ) : <span className="text-slate-500">No deadline</span>}
                    {urgent && <Flag tone="danger" icon={Clock}>Urgent: under 48 hours</Flag>}
                    {!urgent && best.deadline.includes(o.id) && <Flag tone="warning" icon={Clock}>Closes first</Flag>}
                  </td>
                )
              })}
            </Row>
            <Row label="Brand and growth" hint="Your own view">
              {chosen.map((o) => (
                <td key={o.id} className={cell}>
                  <select className="field-input !py-1.5 text-sm" value={settings.ratings[o.id] ?? ''} onChange={(e) => setRating(o.id, e.target.value)} aria-label={`Your rating of ${labels[o.id]} for brand and growth, 0 to 10`}>
                    <option value="">Not rated</option>
                    {RATINGS.map((n) => <option key={n} value={n}>{n} out of 10</option>)}
                  </select>
                  {best.brand.includes(o.id) && <Flag>Your favourite</Flag>}
                </td>
              ))}
            </Row>
            <Row label="Terms and notes">
              {chosen.map((o) => <td key={o.id} className={cell}>{o.terms ? <span className="line-clamp-4 whitespace-pre-line text-xs text-slate-700" title={o.terms}>{o.terms}</span> : <span className="text-slate-500">None given</span>}</td>)}
            </Row>
            <Row label="Your answer">
              {chosen.map((o) => (
                <td key={o.id} className={cell}>
                  <div className="flex flex-wrap gap-2">
                    {o.allowedActions?.includes('ACCEPT') && <Button onClick={() => onAnswer(o, 'accept')} aria-label={`Accept the offer from ${labels[o.id]}`}>Accept</Button>}
                    {o.allowedActions?.includes('DECLINE') && <Button variant="secondary" className="!text-red-600" onClick={() => onAnswer(o, 'decline')} aria-label={`Decline the offer from ${labels[o.id]}`}>Decline</Button>}
                  </div>
                </td>
              ))}
            </Row>
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">Accepting or declining is final. You will be asked to confirm first, exactly as on the offer cards below.</p>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div>
          <h3 className="text-base font-semibold text-navy-900">What matters to you?</h3>
          <p className="mt-0.5 text-xs text-slate-500">Move each slider from 0 (does not matter) to 10 (most important). Your choices are saved on this device.</p>
          <div className="mt-3 space-y-4">
            {FACTORS.map((f) => {
              const v = settings.weights[f.key]
              return (
                <div key={f.key}>
                  <div className="flex items-baseline justify-between gap-3">
                    <label htmlFor={`w-${f.key}`} className="text-sm font-medium text-navy-900">{f.label}</label>
                    <span className="text-xs font-semibold tabular-nums text-slate-700">{v} / 10 &middot; {importanceLabel(v)}</span>
                  </div>
                  <input id={`w-${f.key}`} type="range" min={0} max={10} step={1} value={v} onChange={(e) => setWeight(f.key, e.target.value)}
                    className="mt-1.5 h-2 w-full cursor-pointer accent-sky-600" aria-valuetext={`${v} out of 10, ${importanceLabel(v)}`} aria-describedby={`w-${f.key}-hint`} />
                  <p id={`w-${f.key}-hint`} className="mt-1 text-xs text-slate-500">{f.hint}</p>
                  {f.key === 'location' && (
                    <div className="mt-2">
                      <label htmlFor="pref-city" className="text-xs font-medium text-slate-700">Preferred city (optional)</label>
                      <input id="pref-city" className="field-input mt-1 !py-1.5 text-sm" maxLength={60} placeholder="For example Pune" autoComplete="off"
                        value={settings.city} onChange={(e) => setSettings((s) => ({ ...s, city: e.target.value }))} />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        <div>
          <h3 className="text-base font-semibold text-navy-900">Ranked by your priorities</h3>
          {result.allZero ? (
            <Alert tone="info" className="mt-3">Every slider is at 0, so there is nothing to rank by. Raise at least one slider to see a ranking.</Alert>
          ) : (
            <>
              {why && (
                <div className="mt-3 flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-3.5">
                  <ScoreRing value={result.ranked[0].score} size={96} stroke={10} unit="" label={`Score for ${labels[result.ranked[0].offer.id]}, out of 100`} caption="of 100" />
                  <div className="min-w-0">
                    <Badge tone="info"><Trophy className="mr-1 h-3 w-3" aria-hidden="true" />{result.ranked[0].tied ? 'Tied for the top' : 'Top pick'}</Badge>
                    <p className="mt-1.5 text-sm text-sky-900" data-testid="why">{why}</p>
                  </div>
                </div>
              )}
              <ol className="mt-3 space-y-3" aria-label="Offers ranked by your priorities">
                {result.ranked.map((r) => {
                  const name = labels[r.offer.id]
                  const guess = guessed(r, result.weights)
                  return (
                    <li key={r.offer.id} className="rounded-xl border border-slate-200 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <p className="min-w-0 text-sm font-semibold text-navy-900"><span className="mr-1.5 tabular-nums text-slate-500">#{r.rank}</span>{name}{r.tied && <span className="ml-1.5 text-xs font-normal text-slate-500">(tied)</span>}</p>
                        <p className="shrink-0 text-sm font-bold tabular-nums text-navy-900">{Math.round(r.score)}<span className="text-xs font-medium text-slate-500"> / 100</span></p>
                      </div>
                      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={Math.round(r.score)} aria-valuemin={0} aria-valuemax={100} aria-label={`Score for ${name}`}>
                        <div className={`h-full rounded-full ${r.rank === 1 ? 'bg-emerald-500' : 'bg-sky-500'}`} style={{ width: `${r.score}%` }} />
                      </div>
                      {guess.length > 0 && <p className="mt-1.5 text-xs text-slate-500">Not enough data on {guess.join(' and ')}: counted as neutral.</p>}
                    </li>
                  )
                })}
              </ol>
            </>
          )}
          <p className="mt-3 flex items-start gap-1.5 text-xs text-slate-500"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />Scores compare these offers only. They cannot see growth, culture, the team or your life outside work. Read each offer letter and talk to people you trust before you answer.</p>
        </div>
      </div>

      <div className="mt-6">
        <h3 className="text-base font-semibold text-navy-900">Packages at a glance</h3>
        <HorizontalBarChart data={chartData} labelWidth={112} ariaLabel={`Packages in LPA: ${chosen.map((o) => `${labels[o.id]} ${Number(o.packageLpa) || 0}`).join(', ')}`} />
        {topPkg && <p className="text-xs text-slate-500">Highest package: {labels[topPkg.id]}, {formatPackage(topPkg.packageLpa)} (green bar).</p>}
      </div>
    </section>
  )
}
