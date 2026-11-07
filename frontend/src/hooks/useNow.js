import { useEffect, useState } from 'react'

/** The current time in ms, refreshed every `intervalMs` (default every second) so countdowns stay live. */
export default function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}
