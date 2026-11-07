import { describe, expect, it } from 'vitest'
import { FAILURE_COPY, certificatePath, isPlausibleCode, lookupFailure, roleAtCompany, studiesAt, verifyPath, verifyUrl } from './certificate'

describe('certificate helpers', () => {
  it('accepts URL-safe codes and rejects anything else without a lookup', () => {
    expect(isPlausibleCode('k3J9_x-AbC123xyz')).toBe(true)
    for (const bad of ['', 'abc', '../etc', 'a b c d e', 'x'.repeat(65), '<script>', null, undefined]) expect(isPlausibleCode(bad), String(bad)).toBe(false)
  })

  it('builds the public paths and the printed verification URL', () => {
    expect(verifyPath('abc123')).toBe('/verify/abc123')
    expect(certificatePath('abc123')).toBe('/certificate/abc123')
    expect(verifyUrl('abc123', 'https://campus.example.edu')).toBe('https://campus.example.edu/verify/abc123')
    expect(verifyPath('a/b')).toBe('/verify/a%2Fb')
  })

  it('classifies lookup failures', () => {
    expect(lookupFailure({ response: { status: 404 } })).toBe('invalid')
    expect(lookupFailure({ response: { status: 400 } })).toBe('invalid')
    expect(lookupFailure({ response: { status: 429 } })).toBe('rateLimited')
    expect(lookupFailure({ response: { status: 500 } })).toBe('error')
    expect(lookupFailure(new Error('Network Error'))).toBe('offline')
    expect(lookupFailure(undefined)).toBe('offline')
    for (const k of ['invalid', 'rateLimited', 'offline', 'error']) expect(FAILURE_COPY[k].title && FAILURE_COPY[k].text).toBeTruthy()
  })

  it('joins role/company and department/college, skipping what is missing', () => {
    expect(roleAtCompany({ role: 'Backend Engineer', company: 'Nimbus Labs' })).toBe('Backend Engineer at Nimbus Labs')
    expect(roleAtCompany({ role: 'Engineer' })).toBe('Engineer')
    expect(roleAtCompany(null)).toBe('')
    expect(studiesAt({ department: 'IT', college: 'Demo Institute' })).toBe('IT, Demo Institute')
    expect(studiesAt({ college: 'Demo Institute' })).toBe('Demo Institute')
  })
})
