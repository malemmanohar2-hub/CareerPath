import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { ROLE_HOME } from '../utils/constants'
import useDocumentTitle from '../hooks/useDocumentTitle'

function ErrorScreen({ code, title, text }) {
  const { user } = useAuth()
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <p className="text-6xl font-extrabold text-navy-200">{code}</p>
      <h1 className="mt-2 text-2xl font-bold">{title}</h1>
      <p className="mt-2 max-w-md text-sm text-slate-500">{text}</p>
      <Link to={user ? ROLE_HOME[user.role] : '/login'} className="btn btn-primary mt-6">
        {user ? 'Back to my dashboard' : 'Go to login'}
      </Link>
    </div>
  )
}

export function NotFound() {
  useDocumentTitle('Page not found')
  return <ErrorScreen code="404" title="Page not found" text="The page you are looking for does not exist or has moved." />
}

export function Forbidden() {
  useDocumentTitle('Access denied')
  return <ErrorScreen code="403" title="Access denied" text="Your account does not have permission to view this page." />
}
