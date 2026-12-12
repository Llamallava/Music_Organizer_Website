import { useState } from 'react'
import { Link, NavLink, generatePath, useLocation, useNavigate } from 'react-router-dom'
import { NAV_ITEMS, useCurrentRoute } from '../../app/routes'
import { useAuth } from '../../contexts/auth'
import { Button, ButtonLink } from '../ui/Button'
import { ArrowLeftIcon, CloseIcon, MenuIcon, PlusIcon } from '../ui/icons'
import { AccountMenu } from './AccountMenu'
import { NotificationBell } from './NotificationBell'

const LOGO_SRC = `${import.meta.env.BASE_URL}MOLogo.png`

export function NavBar() {
  const { user, isLoading } = useAuth()
  const { route, params } = useCurrentRoute()
  const location = useLocation()
  const navigate = useNavigate()
  const [menuOpenAt, setMenuOpenAt] = useState<string | null>(null)
  // The mobile menu closes itself whenever the page changes.
  const menuOpen = menuOpenAt === location.pathname

  const parentPath = route?.parent ? generatePath(route.parent, params) : null
  const goBack = () => {
    // Real back when we navigated here inside the app; otherwise go up a level.
    const historyIndex = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (historyIndex > 0) navigate(-1)
    else if (parentPath) navigate(parentPath)
  }

  const isAuthPage = location.pathname === '/auth'

  return (
    <>
      <nav className="app-nav" aria-label="Main">
        {parentPath && user && (
          <Button variant="ghost" size="sm" icon className="app-nav-back" onClick={goBack} aria-label="Back" title="Back">
            <ArrowLeftIcon size={18} />
          </Button>
        )}
        <Link to="/" className="app-brand" aria-label="Music Organizer home">
          <img src={LOGO_SRC} alt="" />
          <span className="app-brand-name">Music Organizer</span>
        </Link>

        {user && (
          <div className="app-nav-links">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.section}
                to={item.to}
                className={`app-nav-link${route?.section === item.section ? ' is-active' : ''}`}
                aria-current={route?.section === item.section ? 'page' : undefined}
              >
                {item.label}
              </NavLink>
            ))}
          </div>
        )}

        <div className="app-nav-spacer" />

        {user ? (
          <div className="app-nav-right">
            <ButtonLink to="/reviews/add" variant="primary" size="sm" className="app-nav-add" aria-label="Add album">
              <PlusIcon size={16} />
              <span className="app-nav-add-label">Add album</span>
            </ButtonLink>
            <NotificationBell />
            <AccountMenu />
            <Button
              variant="ghost"
              icon
              className="app-nav-burger"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpenAt(menuOpen ? null : location.pathname)}
            >
              {menuOpen ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
            </Button>
          </div>
        ) : (
          !isLoading &&
          !isAuthPage && (
            <div className="app-nav-right">
              <ButtonLink to="/auth" variant="ghost" size="sm">Sign in</ButtonLink>
              <ButtonLink to="/auth?mode=sign-up" variant="primary" size="sm">Create account</ButtonLink>
            </div>
          )
        )}
      </nav>

      {user && menuOpen && (
        <div className="app-mobile-menu">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.section}
              to={item.to}
              className={`app-nav-link${route?.section === item.section ? ' is-active' : ''}`}
            >
              {item.label}
            </NavLink>
          ))}
          <NavLink to="/settings" className={`app-nav-link${location.pathname === '/settings' ? ' is-active' : ''}`}>
            Settings
          </NavLink>
        </div>
      )}
    </>
  )
}
