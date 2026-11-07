// Generates the app icons in public/icons/ with Node built-ins only (zlib + a hand-written PNG encoder).
//   node scripts/make-icons.mjs
// The design follows components/Logo.jsx and public/favicon.svg: a navy gradient tile with an up-chevron mark.
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const NAVY_LIGHT = [0x27, 0x3f, 0x6c] // navy-700, top-left of the tile
export const NAVY_DARK = [0x14, 0x22, 0x3d] // navy-900, bottom-right
export const WHITE = [255, 255, 255]
export const SKY = [0x38, 0xa4, 0xf5] // sky-400, the base bar

/** The icons to write: file name, pixel size, and how the tile is drawn. */
export const ICONS = [
  { file: 'icon-192.png', size: 192, rounded: true },
  { file: 'icon-512.png', size: 512, rounded: true },
  // Maskable: full-bleed square (the OS applies its own mask) with the mark kept inside the central 80% "safe zone".
  { file: 'maskable-512.png', size: 512, rounded: false, markScale: 0.9 },
  // iOS rounds the corners itself and wants an opaque square.
  { file: 'apple-touch-icon.png', size: 180, rounded: false },
]

// ---- PNG encoder ------------------------------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'ascii')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

export const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** Encodes RGBA pixels (width * height * 4 bytes, row by row) as an 8-bit RGBA PNG. */
export function encodePng(width, height, rgba) {
  if (rgba.length !== width * height * 4) throw new Error('pixel buffer has the wrong size')
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // colour type: RGBA
  // compression, filter and interlace stay 0
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height) // every row starts with filter type 0 (none)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1)
  }
  return Buffer.concat([PNG_SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

// ---- drawing ----------------------------------------------------------------------------------------------------

// Shapes from favicon.svg, in its 32 x 32 space.
const CHEVRON = [[8, 20.5], [16, 9], [24, 20.5], [18.8, 20.5], [16, 16.6], [13.2, 20.5]]
const BAR = { x: 9, y: 22, w: 14, h: 2.4, r: 1.2 }

function insidePolygon(x, y, poly) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function insideRoundRect(x, y, { x: rx, y: ry, w, h, r }) {
  if (x < rx || x > rx + w || y < ry || y > ry + h) return false
  const cx = x < rx + r ? rx + r : x > rx + w - r ? rx + w - r : x
  const cy = y < ry + r ? ry + r : y > ry + h - r ? ry + h - r : y
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

/**
 * Renders one icon to an RGBA buffer, with 4 x 4 supersampling for smooth edges.
 * `rounded` cuts transparent rounded corners; `markScale` shrinks or grows the mark around the tile centre.
 */
export function renderIcon({ size, rounded = true, markScale = 1.15 }) {
  const px = new Uint8ClampedArray(size * size * 4)
  const radius = size * 0.2237
  const SS = 4
  // The mark is centred on the tile: its own bounding box is x 8-24, y 9-24.4, so its middle is (16, 16.7).
  const cx = 16
  const cy = 16.7
  const unit = (size / 32) * markScale
  const toSvg = (x, y) => [cx + (x - size / 2) / unit, cy + (y - size / 2) / unit]

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const fx = x + (sx + 0.5) / SS
          const fy = y + (sy + 0.5) / SS
          if (rounded && !insideRoundRect(fx, fy, { x: 0, y: 0, w: size, h: size, r: radius })) continue
          const [vx, vy] = toSvg(fx, fy)
          const colour = insidePolygon(vx, vy, CHEVRON) ? WHITE : insideRoundRect(vx, vy, BAR) ? SKY : mix(NAVY_LIGHT, NAVY_DARK, (fx + fy) / (2 * size))
          r += colour[0]; g += colour[1]; b += colour[2]; a += 1
        }
      }
      const i = (y * size + x) * 4
      if (a > 0) {
        px[i] = Math.round(r / a)
        px[i + 1] = Math.round(g / a)
        px[i + 2] = Math.round(b / a)
      }
      px[i + 3] = Math.round((a / (SS * SS)) * 255)
    }
  }
  return px
}

export function buildIcon(spec) {
  return encodePng(spec.size, spec.size, renderIcon(spec))
}

function main() {
  const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons')
  mkdirSync(out, { recursive: true })
  for (const spec of ICONS) {
    const png = buildIcon(spec)
    writeFileSync(join(out, spec.file), png)
    console.log(`${spec.file}  ${spec.size}x${spec.size}  ${png.length} bytes`)
  }
}

// Run only when started from the command line, not when a test imports the encoder.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main()
