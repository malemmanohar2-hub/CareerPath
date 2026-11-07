import { useEffect } from 'react'

/** Asks search engines not to index the current page, for as long as the component is mounted (adds <meta name="robots" content="noindex">). */
export default function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex'
    document.head.appendChild(meta)
    return () => { meta.remove() }
  }, [])
}
