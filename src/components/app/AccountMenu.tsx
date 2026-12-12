import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/auth'
import { useDismiss } from '../../hooks/useDismiss'
import { getInitial } from '../../lib/format'
import { supabase } from '../../lib/supabaseClient'
import { LogOutIcon, SettingsIcon, UsersIcon } from '../ui/icons'

export function AccountMenu() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, open, () => setOpen(false))

  if (!user) return null

  const metadataName = typeof user.user_metadata?.username === 'string' ? user.user_metadata.username.trim() : ''
  const displayName = metadataName || user.email || 'Account'

  const go = (path: string) => {
    setOpen(false)
    navigate(path)
  }

  const signOut = async () => {
    setIsSigningOut(true)
    const { error } = await supabase.auth.signOut()
    setIsSigningOut(false)
    setOpen(false)
    if (!error) navigate('/', { replace: true })
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        className="btn btn-ghost btn-icon"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="avatar">{getInitial(displayName)}</span>
      </button>
      {open && (
        <div role="menu" className="menu" style={{ right: 0, top: 'calc(100% + 8px)', minWidth: 240 }}>
          <div className="flex items-center gap-3 px-2.5 py-2">
            <span className="avatar">{getInitial(displayName)}</span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{metadataName || 'No username'}</p>
              <p className="truncate text-xs text-ink-3">{user.email}</p>
            </div>
          </div>
          <div className="menu-sep" />
          <button type="button" role="menuitem" className="menu-item" onClick={() => go('/settings')}>
            <SettingsIcon /> Settings
          </button>
          <button type="button" role="menuitem" className="menu-item" onClick={() => go('/friends')}>
            <UsersIcon /> Friends &amp; friend code
          </button>
          <div className="menu-sep" />
          <button type="button" role="menuitem" className="menu-item" onClick={() => void signOut()} disabled={isSigningOut}>
            <LogOutIcon /> {isSigningOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      )}
    </div>
  )
}
