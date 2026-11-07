import { describe, expect, it } from 'vitest'
import { inlineText, parseInline, parseMarkdown, safeHref } from './markdownLite'

const types = (nodes) => nodes.map((n) => n.type)
const text = (src) => inlineText(parseInline(src))

describe('safeHref', () => {
  it('accepts http and https only', () => {
    expect(safeHref('https://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    expect(safeHref('http://example.com')).toBe('http://example.com/')
    for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<b>x</b>', 'vbscript:x', '//evil.com', '/relative', 'ftp://x.com', 'https://', 'https://a b.com', '', null, undefined]) {
      expect(safeHref(bad), String(bad)).toBeNull()
    }
  })
})

describe('parseInline', () => {
  it('reads bold, italic and inline code', () => {
    const nodes = parseInline('a **bold** and *italic* and `code()` end')
    expect(types(nodes)).toEqual(['text', 'strong', 'text', 'em', 'text', 'code', 'text'])
    expect(nodes[1].children[0].value).toBe('bold')
    expect(nodes[5].value).toBe('code()')
  })

  it('nests italic inside bold and leaves markers inside code alone', () => {
    const [strong] = parseInline('**bold *both* bold**')
    expect(types(strong.children)).toEqual(['text', 'em', 'text'])
    expect(parseInline('`**not bold**`')).toEqual([{ type: 'code', value: '**not bold**' }])
  })

  it('does not treat math, snake_case or unmatched markers as formatting', () => {
    expect(types(parseInline('2 * 3 * 4'))).toEqual(['text'])
    expect(types(parseInline('use snake_case_names here'))).toEqual(['text'])
    expect(text('**unclosed bold')).toBe('**unclosed bold')
    expect(text('a lone * star')).toBe('a lone * star')
  })

  it('honours backslash escapes', () => {
    expect(text('\\*not italic\\*')).toBe('*not italic*')
  })

  it('turns newlines into line breaks', () => {
    expect(types(parseInline('one\ntwo'))).toEqual(['text', 'br', 'text'])
  })

  it('makes links for http(s) addresses, with the label as children', () => {
    const [link] = parseInline('[Docs](https://example.com/docs)')
    expect(link).toMatchObject({ type: 'link', href: 'https://example.com/docs' })
    expect(inlineText(link.children)).toBe('Docs')
  })

  it('links a bare address but not the full stop after it', () => {
    const nodes = parseInline('See https://example.com/page.')
    expect(nodes[1]).toMatchObject({ type: 'link', href: 'https://example.com/page' })
    expect(nodes[2]).toEqual({ type: 'text', value: '.' })
  })

  it('refuses javascript:, data: and relative link targets: only the label survives', () => {
    for (const url of ['javascript:alert(document.cookie)', 'JAVASCRIPT:alert(1)', 'data:text/html;base64,PHNjcmlwdD4=', '/admin', 'vbscript:x']) {
      const nodes = parseInline(`[click me](${url})`)
      expect(types(nodes), url).toEqual(['text'])
      expect(text(`[click me](${url})`)).toBe('click me')
    }
  })

  it('shows an image as its alt text and never as an image', () => {
    const nodes = parseInline('![a diagram](https://example.com/x.png)')
    expect(types(nodes)).toEqual(['text'])
    expect(text('![a diagram](https://example.com/x.png)')).toBe('a diagram')
  })

  it('keeps HTML as plain text', () => {
    const nodes = parseInline('<script>alert(1)</script> <img src=x onerror=alert(1)> <b>bold?</b>')
    expect(types(nodes)).toEqual(['text'])
    expect(nodes[0].value).toContain('<script>alert(1)</script>')
    expect(nodes[0].value).toContain('<img src=x onerror=alert(1)>')
  })

  it('survives deeply nested and pathological input', () => {
    const deep = `${'**a *b '.repeat(200)}`
    expect(() => parseInline(deep)).not.toThrow()
    expect(() => parseInline('['.repeat(500) + '](' + 'x'.repeat(500))).not.toThrow()
    expect(() => parseInline('`'.repeat(1000))).not.toThrow()
  })
})

describe('parseMarkdown', () => {
  it('splits paragraphs on blank lines and keeps single newlines as breaks', () => {
    const blocks = parseMarkdown('First line\nsecond line\n\nNext paragraph')
    expect(blocks.map((b) => b.type)).toEqual(['p', 'p'])
    expect(types(blocks[0].children)).toEqual(['text', 'br', 'text'])
  })

  it('turns headings into heading blocks', () => {
    const [h] = parseMarkdown('## Big O notation')
    expect(h).toMatchObject({ type: 'heading', level: 2 })
    expect(inlineText(h.children)).toBe('Big O notation')
  })

  it('reads bullet lists with any of - * + markers', () => {
    const [ul] = parseMarkdown('- one\n* two\n- three')
    expect(ul.type).toBe('ul')
    expect(ul.items.map((i) => inlineText(i.children))).toEqual(['one', 'two', 'three'])
  })

  it('reads numbered lists, keeps the start number, and continues across blank lines', () => {
    const [ol] = parseMarkdown('1. first\n\n2. second\n3) third')
    expect(ol).toMatchObject({ type: 'ol', start: 1 })
    expect(ol.items).toHaveLength(3)
    const [later] = parseMarkdown('4. fourth\n5. fifth')
    expect(later.start).toBe(4)
  })

  it('starts a list right after a paragraph line, and folds indented continuation lines into the item', () => {
    const blocks = parseMarkdown('Steps:\n1. Do the first thing\n   which continues here\n2. Done')
    expect(blocks.map((b) => b.type)).toEqual(['p', 'ol'])
    expect(inlineText(blocks[1].items[0].children)).toBe('Do the first thing which continues here')
  })

  it('records nesting depth for indented items', () => {
    const [ul] = parseMarkdown('- parent\n  - child\n    - grandchild')
    expect(ul.items.map((i) => i.depth)).toEqual([0, 1, 2])
  })

  it('reads fenced code blocks with a language and keeps their content verbatim', () => {
    const [code] = parseMarkdown('```python\nfor i in range(3):\n    print(i)  # **not bold**\n```')
    expect(code).toEqual({ type: 'code', lang: 'python', value: 'for i in range(3):\n    print(i)  # **not bold**', closed: true })
  })

  it('treats an unclosed fence as code that is still open (a streaming answer)', () => {
    const [p, code] = parseMarkdown('Here:\n```js\nconst a = 1')
    expect(p.type).toBe('p')
    expect(code).toMatchObject({ type: 'code', lang: 'js', value: 'const a = 1', closed: false })
  })

  it('does not parse markdown, HTML or tables inside code', () => {
    const blocks = parseMarkdown('```\n# not a heading\n| a | b |\n|---|---|\n<script>x</script>\n```')
    expect(blocks).toHaveLength(1)
    expect(blocks[0].value).toContain('<script>x</script>')
  })

  it('reads a simple table with alignment, padding short rows', () => {
    const [t] = parseMarkdown('| Case | Time |\n|:--|--:|\n| Best | O(1) |\n| Worst |\n')
    expect(t.type).toBe('table')
    expect(t.align).toEqual(['left', 'right'])
    expect(t.head.map(inlineText)).toEqual(['Case', 'Time'])
    expect(t.rows.map((r) => r.map(inlineText))).toEqual([['Best', 'O(1)'], ['Worst', '']])
  })

  it('reads a table without outer pipes and one that follows a paragraph line', () => {
    const blocks = parseMarkdown('Compare:\nA | B\n--- | ---\n1 | 2')
    expect(blocks.map((b) => b.type)).toEqual(['p', 'table'])
    expect(blocks[1].rows[0].map(inlineText)).toEqual(['1', '2'])
  })

  it('does not mistake a line with a pipe for a table', () => {
    expect(parseMarkdown('a | b\nc | d').map((b) => b.type)).toEqual(['p'])
  })

  it('reads a horizontal rule', () => {
    expect(parseMarkdown('above\n\n---\n\nbelow').map((b) => b.type)).toEqual(['p', 'hr', 'p'])
  })

  it('handles empty and non-string input', () => {
    expect(parseMarkdown('')).toEqual([])
    expect(parseMarkdown(null)).toEqual([])
    expect(parseMarkdown(undefined)).toEqual([])
  })

  it('keeps raw HTML in every block type as text', () => {
    const blocks = parseMarkdown('<script>alert(1)</script>\n\n- <img src=x onerror=1>\n\n# <b>head</b>\n\n| <i>x</i> | y |\n|--|--|\n| <u>z</u> | w |')
    const flat = JSON.stringify(blocks)
    expect(flat).toContain('<script>alert(1)</script>')
    expect(blocks.map((b) => b.type)).toEqual(['p', 'ul', 'heading', 'table'])
    // no node type exists that could carry markup
    const allowed = new Set(['p', 'ul', 'ol', 'heading', 'table', 'code', 'hr', 'text', 'strong', 'em', 'link', 'br'])
    const walk = (n) => { if (Array.isArray(n)) n.forEach(walk); else if (n && typeof n === 'object') { if (n.type) expect(allowed.has(n.type), n.type).toBe(true); Object.values(n).forEach(walk) } }
    walk(blocks)
  })
})
