import { describe, expect, it } from 'vitest'
import { COMPANY_STATUS, domainMatchesWebsite, hostOf, lookup } from './status'

describe('hostOf', () => {
  it('extracts a lower-cased host without www', () => {
    expect(hostOf('https://WWW.Acme.com/careers')).toBe('acme.com')
  })
  it('returns an empty string for junk', () => {
    expect(hostOf('not a url')).toBe('')
    expect(hostOf('')).toBe('')
  })
})

describe('domainMatchesWebsite', () => {
  it('matches the same domain and subdomains of it', () => {
    expect(domainMatchesWebsite('acme.com', 'https://www.acme.com')).toBe(true)
    expect(domainMatchesWebsite('acme.com', 'https://careers.acme.com')).toBe(true)
    expect(domainMatchesWebsite('mail.acme.com', 'https://acme.com')).toBe(true)
  })
  it('does not match look-alike domains', () => {
    expect(domainMatchesWebsite('acme.com', 'https://acme-jobs.net')).toBe(false)
    expect(domainMatchesWebsite('acme.com', 'https://notacme.com')).toBe(false)
    expect(domainMatchesWebsite('acme.com', 'https://acme.com.evil.io')).toBe(false)
  })
  it('is false when either side is missing', () => {
    expect(domainMatchesWebsite('', 'https://acme.com')).toBe(false)
    expect(domainMatchesWebsite('acme.com', '')).toBe(false)
  })
})

describe('lookup', () => {
  it('maps known statuses and falls back for unknown ones', () => {
    expect(lookup(COMPANY_STATUS, 'APPROVED').tone).toBe('success')
    expect(lookup(COMPANY_STATUS, 'WHAT').label).toBe('WHAT')
    expect(lookup(COMPANY_STATUS, undefined).label).toBe('-')
  })
})
