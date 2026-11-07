// Build-time helper used by frontend/Dockerfile (not needed at runtime).
//
// frontend/index.html contains one small INLINE script (it applies the saved dark/light theme before
// first paint). A strict Content-Security-Policy (script-src 'self') would block it, so instead of
// weakening the policy with 'unsafe-inline' we allow exactly that script by its SHA-256 hash.
//
// This script reads the BUILT dist/index.html, hashes every inline <script> (one without a src attribute),
// and writes a copy of the Caddyfile where the token __CSP_INLINE_SCRIPT_HASHES__ is replaced by the
// matching CSP source expressions, e.g.  'sha256-abc...='
//
// Usage: node csp-hash.mjs <dist/index.html> <Caddyfile in> <Caddyfile out>
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const TOKEN = '__CSP_INLINE_SCRIPT_HASHES__'
const [, , htmlPath, caddyIn, caddyOut] = process.argv
if (!htmlPath || !caddyIn || !caddyOut) {
  console.error('usage: node csp-hash.mjs <index.html> <Caddyfile.in> <Caddyfile.out>')
  process.exit(2)
}

const html = readFileSync(htmlPath, 'utf8')
const hashes = []
for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  const attrs = m[1]
  const body = m[2]
  if (/\bsrc\s*=/i.test(attrs)) continue // external script, covered by 'self'
  if (body.trim() === '') continue
  hashes.push(`'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`)
}

const caddyfile = readFileSync(caddyIn, 'utf8')
if (!caddyfile.includes(TOKEN)) {
  console.error(`Token ${TOKEN} not found in ${caddyIn}`)
  process.exit(1)
}
// split/join (not String.replace) so characters like "$" in the replacement can never be misread.
writeFileSync(caddyOut, caddyfile.split(TOKEN).join(hashes.join(' ')))
console.log(`CSP: allowed ${hashes.length} inline script hash(es): ${hashes.join(' ')}`)
