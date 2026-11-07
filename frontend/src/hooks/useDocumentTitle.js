import { useEffect } from 'react'
import { useLive } from '../components/LiveNotifications'

/** Sets the tab title. While there are unread notifications (live stream connected) it reads "(3) Page | CampusHire". */
export default function useDocumentTitle(title) {
  const { unread } = useLive()
  const prefix = unread > 0 ? `(${unread > 99 ? '99+' : unread}) ` : ''
  useEffect(() => {
    document.title = `${prefix}${title ? `${title} | CampusHire` : 'CampusHire'}`
  }, [title, prefix])
}
