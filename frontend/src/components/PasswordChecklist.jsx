import { Check, Circle } from 'lucide-react'
import { checkPassword } from '../utils/password'

export default function PasswordChecklist({ password = '' }) {
  const { results } = checkPassword(password)
  return (
    <ul className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2" aria-label="Password requirements">
      {results.map((r) => (
        <li key={r.id} className={`flex items-center gap-1.5 text-xs ${r.passed ? 'text-emerald-700' : 'text-slate-500'}`}>
          {r.passed ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Circle className="h-3.5 w-3.5" aria-hidden />}
          <span>{r.label}</span>
          <span className="sr-only">{r.passed ? '(met)' : '(not met)'}</span>
        </li>
      ))}
    </ul>
  )
}
