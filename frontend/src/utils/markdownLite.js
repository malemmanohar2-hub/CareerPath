/**
 * A deliberately small Markdown subset for assistant answers. It produces a plain data tree (never HTML): the React side turns
 * the nodes into elements, so every piece of text reaches the page as a text node and nothing the model (or a student) writes
 * can inject markup. There is no dangerouslySetInnerHTML anywhere in this path.
 *
 * Blocks:  paragraph, heading (# ... ######), bullet list, numbered list, table, fenced code block, horizontal rule.
 * Inline:  **bold**, *italic*, `code`, [text](https://link), bare http(s) URLs, line breaks, backslash escapes.
 * Links are only ever http(s); `javascript:`, `data:`, relative and every other scheme turn into their plain label.
 * Raw HTML is not recognised at all, so `<script>` is simply visible text.
 */

const MAX_DEPTH = 4

/** The URL as a safe href, or null unless it is a well-formed http(s) address. */
export function safeHref(raw) {
  const value = String(raw ?? '').trim()
  if (!/^https?:\/\/[^\s<>"']+$/i.test(value)) return null
  try {
    const u = new URL(value)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null
  } catch {
    return null
  }
}

const isWord = (c) => !!c && /[A-Za-z0-9]/.test(c)

/** Inline nodes: { type: 'text'|'strong'|'em'|'code'|'link'|'br', ... }. */
export function parseInline(src, depth = 0) {
  const s = String(src ?? '')
  const out = []
  let text = ''
  let i = 0

  const flush = () => {
    if (!text) return
    text.split('\n').forEach((part, k) => {
      if (k > 0) out.push({ type: 'br' })
      if (part) out.push({ type: 'text', value: part })
    })
    text = ''
  }

  while (i < s.length) {
    const c = s[i]

    if (c === '\\' && i + 1 < s.length && /[\\`*_[\]()#+\-.!|>~]/.test(s[i + 1])) { text += s[i + 1]; i += 2; continue }

    if (c === '`') {
      let n = 1
      while (s[i + n] === '`') n++
      const ticks = '`'.repeat(n)
      const end = s.indexOf(ticks, i + n)
      if (end > i + n) {
        flush()
        out.push({ type: 'code', value: s.slice(i + n, end).replace(/\n/g, ' ').replace(/^ (.*\S.*) $/, '$1') })
        i = end + n
        continue
      }
      text += ticks
      i += n
      continue
    }

    if (depth < MAX_DEPTH) {
      // **bold** and __bold__
      if ((s.startsWith('**', i) || (s.startsWith('__', i) && !isWord(s[i - 1]))) && i + 2 < s.length && !/\s/.test(s[i + 2])) {
        const mark = s.slice(i, i + 2)
        let end = s.indexOf(mark, i + 2)
        while (end !== -1 && (/\s/.test(s[end - 1]) || (mark === '__' && isWord(s[end + 2])))) end = s.indexOf(mark, end + 1)
        if (end > i + 2) {
          flush()
          out.push({ type: 'strong', children: parseInline(s.slice(i + 2, end), depth + 1) })
          i = end + 2
          continue
        }
      }

      // *italic* and _italic_
      if ((c === '*' || (c === '_' && !isWord(s[i - 1]))) && s[i + 1] !== c && i + 1 < s.length && !/\s/.test(s[i + 1])) {
        let end = -1
        for (let j = i + 1; j < s.length; j++) {
          if (s[j] === '\\') { j++; continue }
          if (s[j] === c && s[j + 1] !== c && !/\s/.test(s[j - 1]) && (c === '*' || !isWord(s[j + 1]))) { end = j; break }
        }
        if (end > i + 1) {
          flush()
          out.push({ type: 'em', children: parseInline(s.slice(i + 1, end), depth + 1) })
          i = end + 1
          continue
        }
      }

      // ![alt](url) is shown as its alt text; [label](url) is a link only for http(s)
      const link = (c === '[' || (c === '!' && s[i + 1] === '[')) ? s.slice(i).match(/^!?\[([^\]\n]*)\]\(\s*((?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"\n]*")?\s*\)/) : null
      if (link) {
        flush()
        const isImage = c === '!'
        const href = isImage ? null : safeHref(link[2])
        const children = parseInline(link[1] || (href ?? ''), depth + 1)
        if (href) out.push({ type: 'link', href, children })
        else out.push(...children)
        i += link[0].length
        continue
      }

      // a bare address
      if ((c === 'h' || c === 'H') && !isWord(s[i - 1])) {
        const bare = s.slice(i).match(/^https?:\/\/[^\s<>"']+/i)
        if (bare) {
          const url = bare[0].replace(/[.,;:!?)\]]+$/, '')
          const href = safeHref(url)
          if (href) {
            flush()
            out.push({ type: 'link', href, children: [{ type: 'text', value: url }] })
            i += url.length
            continue
          }
        }
      }
    }

    text += c
    i++
  }
  flush()
  return out
}

const FENCE = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)[^`]*$/
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/
const HRULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/
const BULLET = /^(\s*)[-*+•]\s+(.*)$/
const NUMBERED = /^(\s*)(\d{1,9})[.)]\s+(.*)$/
const TABLE_SEPARATOR = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/

const splitRow = (line) => {
  let t = line.trim()
  if (t.startsWith('|')) t = t.slice(1)
  if (t.endsWith('|') && !t.endsWith('\\|')) t = t.slice(0, -1)
  return t.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))
}

const startsBlock = (line) => FENCE.test(line) || HEADING.test(line) || HRULE.test(line) || BULLET.test(line) || NUMBERED.test(line)

/** Block nodes. An unclosed code fence (an answer still streaming, or cut off) is returned as code with `closed: false`. */
export function parseMarkdown(src) {
  const lines = String(src ?? '').replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }

    const fence = line.match(FENCE)
    if (fence) {
      const marker = fence[1]
      const close = new RegExp(`^\\s*${marker[0] === '`' ? '`' : '~'}{${marker.length},}\\s*$`)
      const body = []
      let j = i + 1
      while (j < lines.length && !close.test(lines[j])) { body.push(lines[j]); j++ }
      blocks.push({ type: 'code', lang: fence[2] || '', value: body.join('\n'), closed: j < lines.length })
      i = Math.min(j + 1, lines.length)
      continue
    }

    const heading = line.match(HEADING)
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, children: parseInline(heading[2]) })
      i++
      continue
    }

    if (HRULE.test(line)) { blocks.push({ type: 'hr' }); i++; continue }

    if (line.includes('|') && i + 1 < lines.length && lines[i + 1].includes('|') && TABLE_SEPARATOR.test(lines[i + 1]) && /-/.test(lines[i + 1])) {
      const head = splitRow(line)
      const align = splitRow(lines[i + 1]).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left'))
      const rows = []
      let j = i + 2
      while (j < lines.length && lines[j].trim() && lines[j].includes('|')) { rows.push(splitRow(lines[j])); j++ }
      const width = head.length
      blocks.push({
        type: 'table',
        align: head.map((_, k) => align[k] || 'left'),
        head: head.map((c) => parseInline(c)),
        rows: rows.map((r) => Array.from({ length: width }, (_, k) => parseInline(r[k] ?? ''))),
      })
      i = j
      continue
    }

    const first = line.match(BULLET) || line.match(NUMBERED)
    if (first) {
      const ordered = !BULLET.test(line)
      const items = []
      let j = i
      while (j < lines.length) {
        const l = lines[j]
        const m = ordered ? l.match(NUMBERED) : l.match(BULLET)
        if (m) {
          const indent = m[1].length
          items.push({ depth: Math.min(2, Math.floor(indent / 2)), text: ordered ? m[3] : m[2] })
          j++
        } else if (!l.trim()) {
          // a blank line inside a list is fine when the next item of the same kind follows
          let k = j + 1
          while (k < lines.length && !lines[k].trim()) k++
          if (k < lines.length && (ordered ? NUMBERED : BULLET).test(lines[k])) j = k
          else break
        } else if (/^\s{2,}\S/.test(l) && !startsBlock(l) && items.length) {
          items[items.length - 1].text += ` ${l.trim()}`
          j++
        } else break
      }
      blocks.push({
        type: ordered ? 'ol' : 'ul',
        start: ordered ? Number(line.match(NUMBERED)[2]) : undefined,
        items: items.map((it) => ({ depth: it.depth, children: parseInline(it.text) })),
      })
      i = j
      continue
    }

    const para = [line]
    let j = i + 1
    const tableAhead = (k) => lines[k].includes('|') && k + 1 < lines.length && lines[k + 1].includes('|') && /-/.test(lines[k + 1]) && TABLE_SEPARATOR.test(lines[k + 1])
    while (j < lines.length && lines[j].trim() && !startsBlock(lines[j]) && !tableAhead(j)) { para.push(lines[j]); j++ }
    blocks.push({ type: 'p', children: parseInline(para.map((l) => l.trim()).join('\n')) })
    i = j
  }
  return blocks
}

/** The text of inline nodes without any formatting (used for accessible labels and copy). */
export function inlineText(nodes) {
  return (nodes || []).map((n) => (n.type === 'br' ? ' ' : n.children ? inlineText(n.children) : n.value ?? '')).join('')
}
