import { Fragment, memo, useMemo } from 'react'
import { parseMarkdown } from '../../utils/markdownLite'
import CodeBlock from './CodeBlock'

/** Inline nodes -> elements. Every string is a React text node, so it is escaped by React; there is no raw HTML anywhere. */
function Inline({ nodes }) {
  return nodes.map((n, i) => {
    switch (n.type) {
      case 'text': return <Fragment key={i}>{n.value}</Fragment>
      case 'br': return <br key={i} />
      case 'strong': return <strong key={i} className="font-semibold text-navy-900"><Inline nodes={n.children} /></strong>
      case 'em': return <em key={i}><Inline nodes={n.children} /></em>
      case 'code': return <code key={i} className="rounded-md bg-slate-200/70 px-1 py-0.5 font-mono text-[0.85em] text-navy-800">{n.value}</code>
      case 'link': return (
        <a key={i} href={n.href} target="_blank" rel="noopener noreferrer nofollow" className="break-words font-medium text-sky-600 underline decoration-sky-300 underline-offset-2 hover:text-sky-700">
          <Inline nodes={n.children} />
        </a>
      )
      default: return null
    }
  })
}

const ALIGN = { left: 'text-left', center: 'text-center', right: 'text-right' }

function Block({ b }) {
  switch (b.type) {
    case 'p': return <p className="leading-relaxed"><Inline nodes={b.children} /></p>
    case 'heading': return <p className="pt-1 font-bold text-navy-900"><Inline nodes={b.children} /></p> // headings stay small in a chat bubble: a bold line
    case 'hr': return <hr className="border-slate-200" />
    case 'code': return <CodeBlock code={b.value} lang={b.lang} />
    case 'ul': return (
      <ul className="list-disc space-y-1 pl-5 marker:text-slate-400">
        {b.items.map((it, i) => <li key={i} className={it.depth ? 'ml-4' : undefined}><Inline nodes={it.children} /></li>)}
      </ul>
    )
    case 'ol': return (
      <ol start={b.start} className="list-decimal space-y-1 pl-5 marker:font-semibold marker:text-slate-500">
        {b.items.map((it, i) => <li key={i} className={it.depth ? 'ml-4' : undefined}><Inline nodes={it.children} /></li>)}
      </ol>
    )
    case 'table': return (
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[16rem] border-collapse text-left text-[13px]">
          <thead className="bg-slate-50">
            <tr>{b.head.map((c, i) => <th key={i} scope="col" className={`border-b border-slate-200 px-3 py-1.5 font-semibold text-navy-900 ${ALIGN[b.align[i]]}`}><Inline nodes={c} /></th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {b.rows.map((r, ri) => <tr key={ri}>{r.map((c, i) => <td key={i} className={`px-3 py-1.5 align-top ${ALIGN[b.align[i]]}`}><Inline nodes={c} /></td>)}</tr>)}
          </tbody>
        </table>
      </div>
    )
    default: return null
  }
}

/** An assistant answer rendered from the Markdown subset in utils/markdownLite.js. */
const MessageBody = memo(function MessageBody({ text }) {
  const blocks = useMemo(() => parseMarkdown(text), [text])
  return (
    <div className="space-y-2.5 break-words text-sm text-slate-800">
      {blocks.map((b, i) => <Block key={i} b={b} />)}
    </div>
  )
})

export default MessageBody
