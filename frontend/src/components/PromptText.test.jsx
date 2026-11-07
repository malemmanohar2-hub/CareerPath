import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import PromptText, { parsePrompt } from './PromptText'

describe('parsePrompt', () => {
  it('keeps plain text as one paragraph', () => {
    expect(parsePrompt('What is 2+2?')).toEqual([{ type: 'text', value: 'What is 2+2?' }])
  })

  it('splits text and fenced code, keeping the language and the indentation', () => {
    const parts = parsePrompt('What is printed?\n```python\ndef f():\n    return 1\n```\nChoose one.')
    expect(parts).toEqual([
      { type: 'text', value: 'What is printed?' },
      { type: 'code', value: 'def f():\n    return 1', lang: 'python' },
      { type: 'text', value: 'Choose one.' },
    ])
  })

  it('handles several blocks and a fence without a language', () => {
    const parts = parsePrompt('```\na   b\n```\nthen\n```sql\nSELECT 1;\n```')
    expect(parts.map((p) => p.type)).toEqual(['code', 'text', 'code'])
    expect(parts[0]).toEqual({ type: 'code', value: 'a   b', lang: '' })
  })

  it('shows an unclosed fence as ordinary text instead of swallowing the question', () => {
    const parts = parsePrompt('Look:\n```python\nprint(1)')
    expect(parts).toHaveLength(1)
    expect(parts[0].type).toBe('text')
    expect(parts[0].value).toContain('print(1)')
  })

  it('copes with empty input and Windows line breaks', () => {
    expect(parsePrompt('')).toEqual([])
    expect(parsePrompt(undefined)).toEqual([])
    expect(parsePrompt('a\r\n```js\r\nx\r\n```')[1]).toEqual({ type: 'code', value: 'x', lang: 'js' })
  })
})

describe('PromptText', () => {
  it('renders code in a monospace block and never turns question text into markup', () => {
    const { container } = render(<PromptText prompt={'Output of <b>this</b>?\n```java\nSystem.out.println("<i>x</i>");\n```'} />)
    expect(screen.getByText('Output of <b>this</b>?')).toBeInTheDocument()
    const code = container.querySelector('pre code')
    expect(code.textContent).toBe('System.out.println("<i>x</i>");')
    expect(code.className).toContain('font-mono')
    expect(container.querySelector('b, i')).toBeNull()
    expect(screen.getByText('java')).toBeInTheDocument()
  })
})
