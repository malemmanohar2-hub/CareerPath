// Question text with optional fenced code blocks:
//   Some words
//   ```python
//   print(1)
//   ```
// Text keeps its line breaks; code is shown in a monospace block that never wraps or collapses its spaces.
// Plain React text nodes only, so nothing in a question can inject markup.

/** Splits a prompt into [{ type: 'text' | 'code', value, lang }]. An unclosed fence is shown as plain text. */
export function parsePrompt(prompt = '') {
  const lines = String(prompt).replace(/\r\n/g, '\n').split('\n')
  const parts = []
  let text = []
  let i = 0
  const flushText = () => {
    const value = text.join('\n').replace(/^\n+|\n+$/g, '')
    if (value) parts.push({ type: 'text', value })
    text = []
  }
  while (i < lines.length) {
    const open = lines[i].match(/^\s*```\s*([\w+#.-]*)\s*$/)
    if (open) {
      let j = i + 1
      while (j < lines.length && !/^\s*```\s*$/.test(lines[j])) j++
      if (j < lines.length) {
        flushText()
        parts.push({ type: 'code', value: lines.slice(i + 1, j).join('\n'), lang: open[1] || '' })
        i = j + 1
        continue
      }
    }
    text.push(lines[i])
    i++
  }
  flushText()
  return parts
}

export default function PromptText({ prompt, className = '' }) {
  const parts = parsePrompt(prompt)
  return (
    <div className={`space-y-3 ${className}`}>
      {parts.map((p, i) =>
        p.type === 'code' ? (
          <figure key={i} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-slate-700">
            {p.lang && <figcaption className="border-b border-white/10 px-4 py-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">{p.lang}</figcaption>}
            <pre tabIndex={0} className="overflow-x-auto px-4 py-3 text-sm leading-relaxed text-slate-100"><code className="font-mono whitespace-pre">{p.value}</code></pre>
          </figure>
        ) : (
          <p key={i} className="whitespace-pre-wrap">{p.value}</p>
        ),
      )}
    </div>
  )
}
