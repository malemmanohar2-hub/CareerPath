import { useCallback, useEffect, useState } from 'react'
import { certificateService } from '../services/certificateService'
import { isPlausibleCode, lookupFailure } from '../utils/certificate'

/**
 * Looks a certificate up by its public code. `state` is 'loading' | 'valid' | 'invalid' | 'rateLimited' | 'offline' | 'error';
 * `certificate` holds the public fields when valid. A code that cannot be real is rejected without asking the server.
 */
export default function useCertificateLookup(code) {
  const [result, setResult] = useState({ state: 'loading', certificate: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    if (!isPlausibleCode(code)) {
      setResult({ state: 'invalid', certificate: null })
      return undefined
    }
    setResult({ state: 'loading', certificate: null })
    certificateService.verify(code).then(
      (data) => { if (alive) setResult(data && data.valid !== false ? { state: 'valid', certificate: data } : { state: 'invalid', certificate: null }) },
      (e) => { if (alive) setResult({ state: lookupFailure(e), certificate: null }) },
    )
    return () => { alive = false }
  }, [code, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  return { ...result, retry }
}
