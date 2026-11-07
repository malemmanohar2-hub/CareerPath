import { MessageCircleQuestion } from 'lucide-react'
import { suggestionsFor } from '../../utils/assistant'

/** A few starter questions for the page the student is on. Each chip sends its question. */
export default function SuggestedQuestions({ page, onPick, disabled }) {
  const items = suggestionsFor(page)
  return (
    <div>
      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
        <MessageCircleQuestion className="h-3.5 w-3.5" aria-hidden /> Try asking
      </h3>
      <ul className="mt-2.5 flex flex-col gap-2" aria-label="Suggested questions">
        {items.map((q) => (
          <li key={q}>
            <button type="button" disabled={disabled} onClick={() => onPick(q)}
              className="w-full rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-left text-sm font-medium text-sky-800 transition-colors hover:border-sky-400 disabled:cursor-not-allowed disabled:opacity-60">
              {q}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
