import { describe, expect, it } from 'vitest'
import { linkLabel, safeHref } from './urls'

describe('safeHref', () => {
  it('allows http and https links', () => {
    expect(safeHref('https://github.com/someone')).toBe('https://github.com/someone')
    expect(safeHref('  http://example.com/a?b=1  ')).toBe('http://example.com/a?b=1')
  })

  it.each(['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>1</script>', 'vbscript:x', '//evil.example', 'ftp://x.example', '/relative',
    'https://a.example/<script>', 'https://a b.example', '', '   ', null, undefined, 42, {}])('rejects %s', (v) => expect(safeHref(v)).toBeNull())
})

describe('linkLabel', () => {
  it('shows host and path without the protocol, www or trailing slash', () => {
    expect(linkLabel('https://www.github.com/someone/')).toBe('github.com/someone')
    expect(linkLabel('https://linkedin.com/in/x')).toBe('linkedin.com/in/x')
    expect(linkLabel('https://example.com/')).toBe('example.com')
  })
  it('is null for anything unsafe', () => {
    expect(linkLabel('javascript:alert(1)')).toBeNull()
    expect(linkLabel(null)).toBeNull()
  })
})
