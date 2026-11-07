/** Mirrors the backend rule (StrongPasswordValidator). The backend remains the authority. */
export const PASSWORD_RULES = [
  { id: 'length', label: '10-64 characters', test: (p) => p.length >= 10 && p.length <= 64 },
  { id: 'upper', label: 'An uppercase letter', test: (p) => /[A-Z]/.test(p) },
  { id: 'lower', label: 'A lowercase letter', test: (p) => /[a-z]/.test(p) },
  { id: 'digit', label: 'A number', test: (p) => /\d/.test(p) },
  { id: 'special', label: 'A special character', test: (p) => /[^A-Za-z0-9\s]/.test(p) },
]

export function checkPassword(password = '') {
  const results = PASSWORD_RULES.map((r) => ({ ...r, passed: r.test(password) }))
  return { results, valid: results.every((r) => r.passed), score: results.filter((r) => r.passed).length }
}

export const passwordValidate = (value) =>
  checkPassword(value).valid || 'Password does not meet the requirements below'
