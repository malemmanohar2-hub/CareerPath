import { describe, expect, it } from 'vitest'
import { checkPassword, passwordValidate } from './password'

describe('checkPassword', () => {
  it('accepts a password meeting every rule', () => {
    expect(checkPassword('Str0ng!Passw0rd').valid).toBe(true)
  })

  it.each([
    ['too short', 'Aa1!aaa'],
    ['no uppercase', 'str0ng!passw0rd'],
    ['no lowercase', 'STR0NG!PASSW0RD'],
    ['no digit', 'Strong!Password'],
    ['no special character', 'Strong1Password'],
  ])('rejects a password with %s', (_label, pw) => {
    expect(checkPassword(pw).valid).toBe(false)
  })

  it('rejects passwords longer than the backend limit of 64', () => {
    expect(checkPassword(`Aa1!${'a'.repeat(61)}`).valid).toBe(false)
  })

  it('reports which rules were met', () => {
    const { results, score } = checkPassword('abc')
    expect(score).toBe(1)
    expect(results.find((r) => r.id === 'lower').passed).toBe(true)
  })

  it('passwordValidate returns true or an error message', () => {
    expect(passwordValidate('Str0ng!Passw0rd')).toBe(true)
    expect(typeof passwordValidate('weak')).toBe('string')
  })
})
