import { describe, expect, it } from 'vitest'
import { emptyToNull, formatBytes, numOrNull, validatePhotoFile, validateResumeFile } from './files'

const file = (name, type, size) => ({ name, type, size })

describe('validateResumeFile', () => {
  it('accepts a normal PDF', () => {
    expect(validateResumeFile(file('cv.pdf', 'application/pdf', 1000))).toBeNull()
  })
  it('accepts a .pdf name even when the browser gives no type', () => {
    expect(validateResumeFile(file('cv.PDF', '', 1000))).toBeNull()
  })
  it('rejects other file types', () => {
    expect(validateResumeFile(file('cv.docx', 'application/msword', 1000))).toMatch(/PDF/)
    expect(validateResumeFile(file('run.exe', 'application/octet-stream', 1000))).toMatch(/PDF/)
  })
  it('rejects empty and oversized files', () => {
    expect(validateResumeFile(file('cv.pdf', 'application/pdf', 0))).toMatch(/empty/)
    expect(validateResumeFile(file('cv.pdf', 'application/pdf', 5 * 1024 * 1024 + 1))).toMatch(/5 MB/)
  })
  it('rejects a missing file', () => {
    expect(validateResumeFile(undefined)).toBeTruthy()
  })
})

describe('validatePhotoFile', () => {
  it('accepts png, jpeg and webp up to 2 MB', () => {
    expect(validatePhotoFile(file('a.png', 'image/png', 100))).toBeNull()
    expect(validatePhotoFile(file('a.jpg', 'image/jpeg', 100))).toBeNull()
    expect(validatePhotoFile(file('a.webp', 'image/webp', 100))).toBeNull()
  })
  it('rejects svg, gif and oversize images', () => {
    expect(validatePhotoFile(file('a.svg', 'image/svg+xml', 100))).toBeTruthy()
    expect(validatePhotoFile(file('a.gif', 'image/gif', 100))).toBeTruthy()
    expect(validatePhotoFile(file('a.png', 'image/png', 3 * 1024 * 1024))).toMatch(/2 MB/)
  })
})

describe('small helpers', () => {
  it('formats byte sizes', () => {
    expect(formatBytes(500)).toBe('500 B')
    expect(formatBytes(2048)).toBe('2 KB')
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB')
  })
  it('converts form values', () => {
    expect(numOrNull('')).toBeNull()
    expect(numOrNull('8.5')).toBe(8.5)
    expect(numOrNull('abc')).toBeNull()
    expect(emptyToNull('   ')).toBeNull()
    expect(emptyToNull(' x ')).toBe('x')
  })
})
