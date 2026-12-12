import { useEffect } from 'react'
import { Navigate, Route, Routes, generatePath, useLocation, useParams } from 'react-router-dom'
import { APP_ROUTES, REDIRECTS, useCurrentRoute } from './app/routes'
import { NavBar } from './components/app/NavBar'
import EtherealBackground from './components/EtherealBackground'
import Starfield from './components/Starfield'
import { Spinner } from './components/ui/States'
import { useAuth } from './contexts/auth'
import { APP_NAME } from './hooks/useDocumentTitle'

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="grid place-items-center" style={{ minHeight: 'calc(100vh - var(--nav-h))' }}>
        <Spinner large label="Checking your session" />
      </div>
    )
  }

  if (!user) {
    // Remember where they were headed so sign-in can send them back.
    return <Navigate to="/auth" replace state={{ from: `${location.pathname}${location.search}` }} />
  }

  return <>{children}</>
}

function RedirectWithParams({ to }: { to: string }) {
  const params = useParams()
  return <Navigate to={generatePath(to, params)} replace />
}

/** Sets the default tab title for a route; pages with loaded data refine it afterwards. */
function RouteTitle({ title }: { title: string }) {
  useEffect(() => {
    document.title = title === 'Library' ? APP_NAME : `${title} · ${APP_NAME}`
  }, [title])
  return null
}

function App() {
  const { route } = useCurrentRoute()

  return (
    <>
      <EtherealBackground />
      <div aria-hidden style={{ position: 'fixed', inset: 0, zIndex: -3, pointerEvents: 'none' }}>
        <Starfield opacity={0.55} seed={route?.seed ?? 20251} />
      </div>
      <NavBar />
      <Routes>
        {APP_ROUTES.map((appRoute) => (
          <Route
            key={appRoute.path}
            path={appRoute.path}
            element={
              <>
                <RouteTitle title={appRoute.title} />
                {appRoute.access === 'protected' ? <RequireAuth>{appRoute.element}</RequireAuth> : appRoute.element}
              </>
            }
          />
        ))}
        {REDIRECTS.map((redirect) => (
          <Route key={redirect.from} path={redirect.from} element={<RedirectWithParams to={redirect.to} />} />
        ))}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}

export default App
