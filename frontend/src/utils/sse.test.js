import { describe, expect, it, vi } from 'vitest'
import { createSseParser, eventJson, parseSseText, readSseStream } from './sse'

const frame = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`

describe('createSseParser', () => {
  it('parses complete frames', () => {
    const events = parseSseText(frame('meta', { mode: 'AI' }) + frame('delta', { text: 'Hi' }))
    expect(events.map((e) => e.event)).toEqual(['meta', 'delta'])
    expect(eventJson(events[1])).toEqual({ text: 'Hi' })
  })

  it('gives the same result however the text is cut into chunks', () => {
    const text = frame('meta', { mode: 'BASIC', model: null }) + frame('delta', { text: 'a b' }) + frame('done', { stopReason: 'basic' })
    const whole = parseSseText(text)
    for (let size = 1; size <= 9; size++) {
      const p = createSseParser()
      const got = []
      for (let i = 0; i < text.length; i += size) got.push(...p.feed(text.slice(i, i + size)))
      got.push(...p.end())
      expect(got, `chunk size ${size}`).toEqual(whole)
    }
  })

  it('does not emit a frame until its blank line arrives', () => {
    const p = createSseParser()
    expect(p.feed('event: delta\ndata: {"text":"x"}\n')).toEqual([])
    expect(p.feed('\n')).toEqual([{ event: 'delta', data: '{"text":"x"}' }])
  })

  it('joins multi-line data with a newline', () => {
    const [e] = parseSseText('event: delta\ndata: line one\ndata: line two\ndata:\ndata: last\n\n')
    expect(e.data).toBe('line one\nline two\n\nlast')
  })

  it('understands CRLF, lone CR and a CRLF pair split between chunks', () => {
    expect(parseSseText('event: a\r\ndata: 1\r\n\r\nevent: b\rdata: 2\r\r').map((e) => [e.event, e.data])).toEqual([['a', '1'], ['b', '2']])
    const p = createSseParser()
    expect(p.feed('event: a\r\ndata: 1\r')).toEqual([])
    expect(p.feed('\n\r')).toEqual([]) // that last CR may be the first half of another CRLF, so the frame waits
    expect(p.feed('\n')).toEqual([{ event: 'a', data: '1' }])
    expect(p.feed('\n')).toEqual([]) // nothing pending: an extra blank line emits nothing
  })

  it('ignores comments and unknown fields, and defaults the event name to "message"', () => {
    const events = parseSseText(': keep-alive\nid: 7\nretry: 3000\ndata: hello\n\n: another comment\n\n')
    expect(events).toEqual([{ event: 'message', data: 'hello' }])
  })

  it('handles a missing space after the colon, a field without a colon, and a byte order mark', () => {
    expect(parseSseText('﻿event:delta\ndata:{"text":"x"}\n\n')).toEqual([{ event: 'delta', data: '{"text":"x"}' }])
    expect(parseSseText('data\n\n')).toEqual([{ event: 'message', data: '' }])
  })

  it('keeps only one leading space of the value', () => {
    expect(parseSseText('data:   three\n\n')[0].data).toBe('  three')
  })

  it('lets end() finish a last frame that has no trailing blank line, and nothing else', () => {
    const p = createSseParser()
    expect([...p.feed('event: done\ndata: {"stopReason":"end_turn"}'), ...p.end()]).toEqual([{ event: 'done', data: '{"stopReason":"end_turn"}' }])
    expect(createSseParser().end()).toEqual([])
  })

  it('parses error frames', () => {
    const [e] = parseSseText(frame('error', { message: 'Too many messages. Try again in 20 seconds.' }))
    expect(e.event).toBe('error')
    expect(eventJson(e).message).toMatch(/Try again/)
  })
})

describe('eventJson', () => {
  it('returns the object, or { raw } for text and non-object JSON', () => {
    expect(eventJson({ data: '{"a":1}' })).toEqual({ a: 1 })
    expect(eventJson({ data: 'plain' })).toEqual({ raw: 'plain' })
    expect(eventJson({ data: '42' })).toEqual({ raw: '42' })
    expect(eventJson({ data: 'null' })).toEqual({ raw: 'null' })
  })
})

const streamOf = (chunks) => {
  let i = 0
  return new ReadableStream({
    pull(controller) {
      if (i < chunks.length) controller.enqueue(chunks[i++])
      else controller.close()
    },
  })
}

describe('readSseStream', () => {
  const enc = new TextEncoder()

  it('decodes a multi-byte character split across two chunks', async () => {
    const bytes = enc.encode(frame('delta', { text: 'café € 🚀' }))
    // cut inside the euro sign and inside the rocket emoji
    const euro = bytes.indexOf(0xe2)
    const rocket = bytes.indexOf(0xf0)
    const chunks = [bytes.slice(0, euro + 1), bytes.slice(euro + 1, rocket + 2), bytes.slice(rocket + 2)]
    const got = []
    await readSseStream(streamOf(chunks), (e) => got.push(e))
    expect(got).toHaveLength(1)
    expect(eventJson(got[0]).text).toBe('café € 🚀')
  })

  it('delivers events in order, one chunk at a time', async () => {
    const chunks = [frame('meta', { mode: 'AI' }), frame('delta', { text: 'A' }), frame('delta', { text: 'B' }), frame('done', {})].map((s) => enc.encode(s))
    const got = []
    await readSseStream(streamOf(chunks), (e) => got.push(e.event))
    expect(got).toEqual(['meta', 'delta', 'delta', 'done'])
  })

  it('stops without a half-frame when the signal aborts', async () => {
    const ctl = new AbortController()
    const onEvent = vi.fn()
    let pulls = 0
    const body = new ReadableStream({
      pull(controller) {
        pulls++
        if (pulls === 1) controller.enqueue(enc.encode(frame('delta', { text: 'one' }) + 'event: delta\ndata: {"te'))
        else return new Promise(() => {}) // never produces more
      },
      cancel() {},
    })
    const run = readSseStream(body, onEvent, { signal: ctl.signal })
    await new Promise((r) => setTimeout(r, 10))
    ctl.abort()
    await run
    expect(onEvent).toHaveBeenCalledTimes(1)
  })
})
