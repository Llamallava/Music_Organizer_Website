import { Spinner } from '../components/ui/States'
import { useAuth } from '../contexts/auth'
import LandingPage from './LandingPage'
import LibraryPage from './LibraryPage'

/** `/` is the library when signed in and the landing page otherwise. */
function HomeRoute() {
  const { user, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="grid place-items-center" style={{ minHeight: 'calc(100vh - var(--nav-h))' }}>
        <Spinner large />
      </div>
    )
  }

  return user ? <LibraryPage /> : <LandingPage />
}

export default HomeRoute
