import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (p) => readFileSync(resolve(process.cwd(), p), 'utf8') // vitest runs from the frontend folder
const manifest = JSON.parse(read('public/manifest.webmanifest'))
const html = read('index.html')

describe('web app manifest', () => {
  it('is an installable, standalone CampusHire app', () => {
    expect(manifest.name).toBe('CampusHire')
    expect(manifest.short_name).toBeTruthy()
    expect(manifest.short_name.length).toBeLessThanOrEqual(12)
    expect(manifest.display).toBe('standalone')
    expect(manifest.start_url).toBe('/')
    expect(manifest.scope).toBe('/')
  })

  it('uses the navy palette for the theme colour and a light background', () => {
    expect(manifest.theme_color).toBe('#14223d') // navy-900 in tailwind.config.js
    expect(manifest.background_color).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('lists 192 and 512 icons and a maskable 512 icon, all of which exist', () => {
    const find = (sizes, purpose) => manifest.icons.find((i) => i.sizes === sizes && i.purpose === purpose)
    expect(find('192x192', 'any')).toBeTruthy()
    expect(find('512x512', 'any')).toBeTruthy()
    expect(find('512x512', 'maskable')).toBeTruthy()
    for (const icon of manifest.icons) {
      expect(icon.type).toBe('image/png')
      expect(() => readFileSync(resolve(process.cwd(), `public${icon.src}`))).not.toThrow()
    }
  })
})

describe('index.html', () => {
  it('links the manifest, theme colour and Apple touch icon', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest"')
    expect(html).toMatch(/<meta name="theme-color"/)
    expect(html).toContain('rel="apple-touch-icon" href="/icons/apple-touch-icon.png"')
    expect(html).toContain('apple-mobile-web-app-capable')
  })
})

describe('offline page', () => {
  const offline = read('public/offline.html')
  it('is self-contained: styled, with a Retry button, no external resources and no inline script (the site CSP forbids it)', () => {
    expect(offline).toContain('<style>')
    expect(offline).toMatch(/<button[^>]*id="retry"[^>]*>Retry<\/button>/)
    expect(offline).not.toMatch(/https?:\/\//)
    expect(offline).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i)
    expect(offline).toContain('<script src="/offline.js"')
    expect(read('public/offline.js')).toContain('location.reload')
  })
})
