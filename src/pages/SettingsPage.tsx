import { useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import AlbumCover from '../components/AlbumCover'
import { Button } from '../components/ui/Button'
import { CopyIcon, LogOutIcon } from '../components/ui/icons'
import { PageHeader } from '../components/ui/Layout'
import { ErrorState, LoadingState } from '../components/ui/States'
import { useToast } from '../components/ui/toast'
import { useAuth } from '../contexts/auth'
import { useBackground } from '../contexts/background'
import { useAsync } from '../hooks/useAsync'
import { useCopy } from '../hooks/useCopy'
import {
  getAutoBackgroundEnabledForCurrentUser,
  getBackgroundAllCoversEnabledForCurrentUser,
  getMyProfile,
  setAutoBackgroundEnabledForCurrentUser,
  setBackgroundAllCoversEnabledForCurrentUser,
  setHomeBackgroundForCurrentUser,
  updateMyEmail,
  updateMyPassword,
  updateMyUsername,
  type MyProfile,
} from '../lib/db/profileData'
import { supabase } from '../lib/supabaseClient'

type LoadedSettings = { profile: MyProfile; autoBackground: boolean; allCovers: boolean }

const loadSettings = async (): Promise<LoadedSettings> => {
  const [profile, autoBackground, allCovers] = await Promise.all([
    getMyProfile(),
    // Fall back to the defaults if the settings columns haven't been migrated yet.
    getAutoBackgroundEnabledForCurrentUser().catch(() => true),
    getBackgroundAllCoversEnabledForCurrentUser().catch(() => false),
  ])
  return { profile, autoBackground, allCovers }
}

function SettingsPage() {
  const settings = useAsync('settings', loadSettings)
  return (
    <main className="page page-narrow">
      <PageHeader title="Settings" />
      {settings.error && <ErrorState title="Couldn't load your settings" message={settings.error} onRetry={settings.reload} />}
      {settings.isLoading && <LoadingState />}
      {settings.data && <SettingsForm initial={settings.data} />}
    </main>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="eyebrow mb-3">{title}</h2>
      <div className="card card-pad">{children}</div>
    </section>
  )
}

function SettingsForm({ initial }: { initial: LoadedSettings }) {
  const { user } = useAuth()
  const toast = useToast()
  const copy = useCopy()
  const navigate = useNavigate()
  const background = useBackground()

  const [username, setUsername] = useState(initial.profile.username ?? '')
  const [savedUsername, setSavedUsername] = useState(initial.profile.username ?? '')
  const [usernameBusy, setUsernameBusy] = useState(false)
  const [usernameError, setUsernameError] = useState<string | null>(null)

  const [email, setEmail] = useState('')
  const [emailBusy, setEmailBusy] = useState(false)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [emailSentTo, setEmailSentTo] = useState<string | null>(null)

  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)

  const [autoBackground, setAutoBackground] = useState(initial.autoBackground)
  const [allCovers, setAllCovers] = useState(initial.allCovers)
  const [toggleBusy, setToggleBusy] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  const saveUsername = async (event: FormEvent) => {
    event.preventDefault()
    setUsernameBusy(true)
    setUsernameError(null)
    try {
      const saved = await updateMyUsername(username)
      setSavedUsername(saved)
      setUsername(saved)
      toast({ message: 'Username updated.', tone: 'success' })
    } catch (error) {
      setUsernameError(error instanceof Error ? error.message : 'Could not update username.')
    } finally {
      setUsernameBusy(false)
    }
  }

  const saveEmail = async (event: FormEvent) => {
    event.preventDefault()
    setEmailBusy(true)
    setEmailError(null)
    try {
      await updateMyEmail(email)
      setEmailSentTo(email.trim())
      setEmail('')
    } catch (error) {
      setEmailError(error instanceof Error ? error.message : 'Could not change email.')
    } finally {
      setEmailBusy(false)
    }
  }

  const savePassword = async (event: FormEvent) => {
    event.preventDefault()
    if (password !== passwordConfirm) {
      setPasswordError("The passwords don't match.")
      return
    }
    setPasswordBusy(true)
    setPasswordError(null)
    try {
      await updateMyPassword(password)
      setPassword('')
      setPasswordConfirm('')
      toast({ message: 'Password changed.', tone: 'success' })
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : 'Could not change password.')
    } finally {
      setPasswordBusy(false)
    }
  }

  const toggle = async (setting: 'auto' | 'all', value: boolean) => {
    const [set, save] =
      setting === 'auto' ? [setAutoBackground, setAutoBackgroundEnabledForCurrentUser] : [setAllCovers, setBackgroundAllCoversEnabledForCurrentUser]
    set(value)
    setToggleBusy(true)
    try {
      await save(value)
      background.refresh()
    } catch (error) {
      set(!value)
      toast({ message: error instanceof Error ? error.message : 'Could not save that setting.', tone: 'error' })
    } finally {
      setToggleBusy(false)
    }
  }

  const unpin = async () => {
    try {
      await setHomeBackgroundForCurrentUser(null)
      background.refresh()
      toast({ message: 'Background unpinned.' })
    } catch (error) {
      toast({ message: error instanceof Error ? error.message : 'Could not unpin.', tone: 'error' })
    }
  }

  const signOut = async () => {
    setSigningOut(true)
    const { error } = await supabase.auth.signOut()
    if (error) {
      setSigningOut(false)
      toast({ message: error.message, tone: 'error' })
      return
    }
    navigate('/', { replace: true })
  }

  return (
    <>
      <Section title="Profile">
        <form onSubmit={saveUsername} className="field" noValidate>
          <label className="field-label" htmlFor="settings-username">Username</label>
          <div className="flex gap-2">
            <input
              id="settings-username"
              className="input"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              minLength={3}
              maxLength={32}
              autoComplete="username"
              aria-invalid={usernameError ? true : undefined}
            />
            <Button type="submit" variant="primary" disabled={usernameBusy || username.trim() === savedUsername || username.trim().length === 0}>
              {usernameBusy ? 'Saving…' : 'Save'}
            </Button>
          </div>
          <p className={usernameError ? 'field-error' : 'field-hint'}>{usernameError ?? 'Friends see this name. 3–32 characters.'}</p>
        </form>

        {initial.profile.friendCode && (
          <div className="mt-6">
            <p className="field-label">Friend code</p>
            <div className="mt-1 flex items-center gap-3">
              <p className="friend-code" style={{ fontSize: 20 }}>{initial.profile.friendCode}</p>
              <Button variant="ghost" size="sm" icon onClick={() => void copy(initial.profile.friendCode!, 'Friend code')} aria-label="Copy friend code">
                <CopyIcon size={16} />
              </Button>
            </div>
          </div>
        )}
      </Section>

      <Section title="Library background">
        <div className="setting-row">
          <div>
            <p className="setting-title">Album covers behind your library</p>
            <p className="setting-desc">Fade through covers from your recent reviews at the top of your library.</p>
          </div>
          <button type="button" role="switch" className="toggle" aria-checked={autoBackground} aria-label="Album covers behind your library" disabled={toggleBusy} onClick={() => void toggle('auto', !autoBackground)} />
        </div>
        <div className="setting-row">
          <div>
            <p className="setting-title">Use every album</p>
            <p className="setting-desc">Pick covers at random from your whole library instead of just recent ones.</p>
          </div>
          <button type="button" role="switch" className="toggle" aria-checked={allCovers} aria-label="Use every album" disabled={toggleBusy || !autoBackground} onClick={() => void toggle('all', !allCovers)} />
        </div>
        <div className="setting-row">
          <div className="flex min-w-0 items-center gap-3">
            {background.pinnedUrl && (
              <div className="w-12 shrink-0">
                <AlbumCover src={background.pinnedUrl} alt="Pinned cover" />
              </div>
            )}
            <div className="min-w-0">
              <p className="setting-title">Pinned cover</p>
              <p className="setting-desc">
                {background.pinnedUrl
                  ? 'This cover always shows. Unpin it to go back to the rotation.'
                  : 'None. Pin one from an album’s menu in your library to always show it.'}
              </p>
            </div>
          </div>
          {background.pinnedUrl && <Button size="sm" onClick={() => void unpin()}>Unpin</Button>}
        </div>
      </Section>

      <Section title="Account">
        <form onSubmit={saveEmail} className="field" noValidate>
          <label className="field-label" htmlFor="settings-email">Email</label>
          <p className="field-hint">Currently <span className="text-ink-2">{user?.email ?? 'unknown'}</span></p>
          <div className="flex gap-2">
            <input
              id="settings-email"
              type="email"
              className="input"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="New email address"
              autoComplete="email"
              aria-invalid={emailError ? true : undefined}
            />
            <Button type="submit" disabled={emailBusy || email.trim().length === 0}>{emailBusy ? 'Sending…' : 'Change'}</Button>
          </div>
          {emailError && <p className="field-error">{emailError}</p>}
          {emailSentTo && (
            <div className="notice notice-info mt-1">
              Check your inbox at <strong>{emailSentTo}</strong> and confirm the change. Your email stays the same until you do.
            </div>
          )}
        </form>

        <div className="my-6"><hr className="divider" /></div>

        <form onSubmit={savePassword} className="flex flex-col gap-3" noValidate>
          <p className="field-label">Password</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="password"
              className="input"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="New password"
              autoComplete="new-password"
              aria-label="New password"
            />
            <input
              type="password"
              className="input"
              value={passwordConfirm}
              onChange={(event) => setPasswordConfirm(event.target.value)}
              placeholder="Repeat new password"
              autoComplete="new-password"
              aria-label="Repeat new password"
            />
          </div>
          <p className={passwordError ? 'field-error' : 'field-hint'}>{passwordError ?? 'At least 8 characters.'}</p>
          <div>
            <Button type="submit" disabled={passwordBusy || password.length === 0}>{passwordBusy ? 'Saving…' : 'Change password'}</Button>
          </div>
        </form>
      </Section>

      <Button variant="danger" onClick={() => void signOut()} disabled={signingOut}>
        <LogOutIcon size={16} /> {signingOut ? 'Signing out…' : 'Sign out'}
      </Button>
    </>
  )
}

export default SettingsPage
