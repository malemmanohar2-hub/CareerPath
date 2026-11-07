import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
// The generator lives outside src (scripts/make-icons.mjs); a test may import it because it only runs main() when started from the command line.
import { ICONS, NAVY_DARK, NAVY_LIGHT, PNG_SIGNATURE, buildIcon, crc32, encodePng, renderIcon } from '../../scripts/make-icons.mjs'

const publicFile = (p) => readFileSync(resolve(process.cwd(), 'public', p)) // vitest runs from the frontend folder

/** Reads the chunks of a PNG and checks every CRC. */
function chunks(png) {
  const out = []
  let at = 8
  while (at < png.length) {
    const len = png.readUInt32BE(at)
    const type = png.toString('ascii', at + 4, at + 8)
    const data = png.subarray(at + 8, at + 8 + len)
    expect(png.readUInt32BE(at + 8 + len), `CRC of ${type}`).toBe(crc32(png.subarray(at + 4, at + 8 + len)))
    out.push({ type, data })
    at += 12 + len
  }
  return out
}
const pixel = (rgba, size, x, y) => Array.from(rgba.subarray((y * size + x) * 4, (y * size + x) * 4 + 4))

describe('committed icon files', () => {
  it.each(ICONS)('$file is a real PNG of $size x $size', ({ file, size }) => {
    const png = publicFile(`icons/${file}`)
    expect(png.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true)
    const [ihdr, ...rest] = chunks(png)
    expect(ihdr.type).toBe('IHDR')
    expect(ihdr.data.readUInt32BE(0)).toBe(size)
    expect(ihdr.data.readUInt32BE(4)).toBe(size)
    expect(ihdr.data[8]).toBe(8) // bit depth
    expect(ihdr.data[9]).toBe(6) // RGBA
    expect(rest.at(-1).type).toBe('IEND')
    const raw = inflateSync(Buffer.concat(rest.filter((c) => c.type === 'IDAT').map((c) => c.data)))
    expect(raw.length).toBe((size * 4 + 1) * size)
  })

  it('declares exactly the sizes the manifest promises', () => {
    expect(ICONS.map((i) => `${i.file}:${i.size}`)).toEqual(['icon-192.png:192', 'icon-512.png:512', 'maskable-512.png:512', 'apple-touch-icon.png:180'])
  })
})

describe('icon renderer', () => {
  it('draws navy, a white chevron and transparent rounded corners (regular icons)', () => {
    const size = 96
    const rgba = renderIcon({ size, rounded: true })
    expect(pixel(rgba, size, 0, 0)[3]).toBe(0) // corner is cut away
    expect(pixel(rgba, size, size / 2, size - 3)[3]).toBe(255) // bottom edge middle is opaque
    const [r, g, b] = pixel(rgba, size, 8, 40)
    expect(r).toBeGreaterThanOrEqual(NAVY_DARK[0]); expect(r).toBeLessThanOrEqual(NAVY_LIGHT[0] + 2)
    expect(b).toBeGreaterThan(g)
    // the chevron's apex area is white: x at the middle, y a little under the top of the mark
    expect(pixel(rgba, size, size / 2, Math.round(size * 0.46))).toEqual([255, 255, 255, 255])
  })

  it('is fully opaque with no rounded corners for maskable and Apple icons', () => {
    const size = 64
    const rgba = renderIcon({ size, rounded: false, markScale: 0.9 })
    for (const [x, y] of [[0, 0], [size - 1, 0], [0, size - 1], [size - 1, size - 1]]) expect(pixel(rgba, size, x, y)[3]).toBe(255)
  })

  it('keeps the maskable mark inside the 80% safe zone', () => {
    const size = 128
    const rgba = renderIcon({ size, rounded: false, markScale: 0.9 })
    const bg = (x, y) => { const p = pixel(rgba, size, x, y); return p[0] < 80 && p[2] < 130 } // navy-ish
    const margin = Math.round(size * 0.1)
    for (let i = 0; i < size; i++) for (const [x, y] of [[i, margin - 1], [i, size - margin], [margin - 1, i], [size - margin, i]]) expect(bg(x, y), `${x},${y}`).toBe(true)
  })

  it('encodes to a valid PNG whose pixels decode back', () => {
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 1, 2, 3, 4])
    const png = encodePng(2, 2, rgba)
    expect(png.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true)
    const parts = chunks(png)
    const raw = inflateSync(parts.find((c) => c.type === 'IDAT').data)
    expect(raw.length).toBe((2 * 4 + 1) * 2)
    expect(raw[0]).toBe(0) // filter byte
    expect(Array.from(raw.subarray(1, 9))).toEqual([255, 0, 0, 255, 0, 255, 0, 255])
    expect(Array.from(raw.subarray(10, 18))).toEqual([0, 0, 255, 255, 1, 2, 3, 4])
  })

  it('rejects a pixel buffer of the wrong size and builds a icon end to end', () => {
    expect(() => encodePng(2, 2, new Uint8ClampedArray(3))).toThrow()
    const png = buildIcon({ size: 32, rounded: true })
    expect(chunks(png)[0].data.readUInt32BE(0)).toBe(32)
  })

  it('computes the standard CRC-32', () => {
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926)
  })
})
