import { useRef } from 'react'
import { Mic, Square } from 'lucide-react'
import useSpeechRecognition from '../../hooks/useSpeechRecognition'
import { MAX_ANSWER_CHARS, countWords, lengthHint, TARGET_MAX_WORDS, TARGET_MIN_WORDS } from '../../utils/mockInterview'

const HINT_TONE = { empty: 'text-slate-500', short: 'text-slate-500', good: 'text-emerald-700', long: 'text-amber-600' }

/**
 * The answer textarea: a live word count, a gentle target-length hint, Ctrl+Enter to submit and optional dictation. The dictation button
 * only exists when the browser supports speech recognition. Dictated phrases are appended where the cursor stops (the end of the text).
 */
export default function AnswerBox({ value, onChange, onSubmit, disabled }) {
  const area = useRef(null)
  const valueRef = useRef(value)
  valueRef.current = value

  const speech = useSpeechRecognition({
    lang: 'en-IN',
    onFinal: (text) => {
      const current = valueRef.current
      const joined = `${current}${current && !/\s$/.test(current) ? ' ' : ''}${text}`
      onChange(joined.slice(0, MAX_ANSWER_CHARS))
    },
  })

  const words = countWords(value)
  const hint = lengthHint(words)
  const full = value.length >= MAX_ANSWER_CHARS

  const keyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      onSubmit()
    }
  }

  const toggleDictation = () => {
    if (speech.listening) {
      speech.stop()
    } else {
      speech.start()
      area.current?.focus()
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <label htmlFor="mi-answer" className="field-label !mb-0">Your answer</label>
        {speech.supported && (
          <button type="button" onClick={toggleDictation} aria-pressed={speech.listening} disabled={disabled}
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-sm font-semibold transition-colors disabled:opacity-60 ${speech.listening ? 'border-red-200 bg-red-50 text-red-700' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
            {speech.listening ? <Square className="h-4 w-4" aria-hidden /> : <Mic className="h-4 w-4" aria-hidden />}
            {speech.listening ? 'Stop dictation' : 'Dictate'}
          </button>
        )}
      </div>
      <textarea id="mi-answer" ref={area} rows={9} value={value} maxLength={MAX_ANSWER_CHARS} disabled={disabled}
        onChange={(e) => onChange(e.target.value)} onKeyDown={keyDown}
        aria-describedby="mi-answer-hint mi-answer-count"
        placeholder="Type your answer the way you would say it in the interview..."
        className="field-input mt-2 min-h-[11rem] resize-y leading-relaxed" />
      {speech.listening && (
        <p role="status" className="mt-2 flex items-center gap-2 text-sm font-medium text-red-700">
          <span className="relative flex h-2.5 w-2.5" aria-hidden>
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
          </span>
          Listening... speak your answer{speech.interim ? <span className="font-normal text-slate-500">: {speech.interim}</span> : null}
        </p>
      )}
      {speech.error && <p role="alert" className="mt-2 text-sm text-amber-600">{speech.error}</p>}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
        <p id="mi-answer-hint" className={HINT_TONE[hint.level]}>{hint.text}</p>
        <p id="mi-answer-count" className="tabular-nums text-slate-500">
          <span className={words >= TARGET_MIN_WORDS && words <= TARGET_MAX_WORDS ? 'font-semibold text-emerald-700' : 'font-semibold'}>{words}</span> {words === 1 ? 'word' : 'words'}
          {full && <span className="ml-2 text-amber-600">Character limit reached ({MAX_ANSWER_CHARS})</span>}
        </p>
      </div>
    </div>
  )
}
