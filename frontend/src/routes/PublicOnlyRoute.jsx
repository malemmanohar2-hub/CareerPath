import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { FullPageSpinner } from '../components/Spinner'
import { ROLE_HOME } from '../utils/constants'

/** Login / registration pages: a signed-in user is sent straight to their own dashboard. */
export default function PublicOnlyRoute() {
  const { user, loading } = useAuth()
  if (loading) return <FullPageSpinner />
  if (user) return <Navigate to={ROLE_HOME[user.role]} replace />
  return <Outlet />
}
