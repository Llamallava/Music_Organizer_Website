import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { Segmented } from '../components/ui/Layout'
import { Spinner } from '../components/ui/States'
import { useAuth } from '../contexts/auth'
import { supabase } from '../lib/supabaseClient'

type AuthMode = 'sign-in' | 'sign-up'

/** Only same-app paths, so a crafted link can't bounce people to another site after sign-in. */
const safeReturnPath = (value: unknown) => (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/')

function AuthPage() {
  const { user, isLoading } = useAuth()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const mode: AuthMode = params.get('mode') === 'sign-up' ? 'sign-up' : 'sign-in'
  const returnTo = safeReturnPath((location.state as { from?: unknown } | null)?.from)

  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmEmailFor, setConfirmEmailFor] = useState<string | null>(null)

  if (isLoading) {
    return (
      <main className="grid place-items-center" style={{ minHeight: 'calc(100vh - var(--nav-h))' }}>
        <Spinner large />
      </main>
    )
  }
  // Signing in updates the shared session, which lands here and sends you on.
  if (user) return <Navigate to={returnTo} replace />

  const setMode = (next: AuthMode) => {
    setError(null)
    setConfirmEmailFor(null)
    // Keep router state (where to return) when switching modes.
    setParams(next === 'sign-up' ? { mode: 'sign-up' } : {}, { replace: true, state: location.state })
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setIsSubmitting(true)
    try {
      if (mode === 'sign-in') {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (signInError) throw signInError
        return
      }
      const trimmedUsername = username.trim()
      if (trimmedUsername.length < 3 || trimmedUsername.length > 32) throw new Error('Username must be between 3 and 32 characters.')
      if (password.length < 8) throw new Error('Password must be at least 8 characters.')
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { username: trimmedUsername } },
      })
      if (signUpError) throw signUpError
      if (!data.session) {
        // Email confirmation is on: there's no session until they click the link.
        setConfirmEmailFor(email.trim())
        setPassword('')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="grid place-items-center px-6 py-10" style={{ minHeight: 'calc(100vh - var(--nav-h))' }}>
      <div className="card card-pad w-full" style={{ maxWidth: 420, padding: 28 }}>
        <h1 className="page-title" style={{ fontSize: 24 }}>{mode === 'sign-in' ? 'Welcome back' : 'Create your account'}</h1>
        <p className="page-subtitle mb-5">
          {mode === 'sign-in' ? 'Sign in to keep reviewing.' : 'Keep track of every album you listen to, one track at a time.'}
        </p>

        <Segmented
          label="Sign in or create an account"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'sign-in', label: 'Sign in' },
            { value: 'sign-up', label: 'Create account' },
          ]}
        />

        {confirmEmailFor ? (
          <div className="notice notice-success mt-5">
            Almost there. We sent a confirmation link to <strong>{confirmEmailFor}</strong>. Open it, then come back and sign in.
            <div className="mt-3">
              <Button size="sm" onClick={() => setMode('sign-in')}>Go to sign in</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-5 flex flex-col gap-4" noValidate>
            {mode === 'sign-up' && (
              <label className="field">
                <span className="field-label">Username</span>
                <input className="input" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} minLength={3} maxLength={32} required />
                <span className="field-hint">What friends will see. 3–32 characters.</span>
              </label>
            )}
            <label className="field">
              <span className="field-label">Email</span>
              <input className="input" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoFocus />
            </label>
            <label className="field">
              <span className="field-label">Password</span>
              <input
                className="input"
                type="password"
                autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={8}
                required
              />
              {mode === 'sign-up' && <span className="field-hint">At least 8 characters.</span>}
            </label>

            {error && <div className="notice notice-error" role="alert">{error}</div>}

            <Button type="submit" variant="primary" size="lg" block disabled={isSubmitting || !email.trim() || !password}>
              {isSubmitting ? 'One moment…' : mode === 'sign-in' ? 'Sign in' : 'Create account'}
            </Button>
          </form>
        )}
      </div>
    </main>
  )
}

export default AuthPage
