import { useState, useSyncExternalStore } from 'react'
import type { FormEvent, ReactNode } from 'react'
import {
  supabase,
  getRecoveryState,
  subscribeRecovery,
  endPasswordRecovery
} from './supabase'
import './Auth.css'

export default function PasswordRecoveryGate({
  children
}: {
  children: ReactNode
}) {
  const recovery = useSyncExternalStore(
    subscribeRecovery,
    getRecoveryState
  )

  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [completedUserId, setCompletedUserId] =
    useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    if (recovery.status !== 'ready') return

    if (password.length < 8) {
      setError('Das Passwort muss mindestens 8 Zeichen haben.')
      return
    }

    if (password !== confirmation) {
      setError('Die Passwörter stimmen nicht überein.')
      return
    }

    setLoading(true)

    try {
      const { data, error: userError } =
        await supabase.auth.getUser()

      if (userError || data.user?.id !== recovery.userId) {
        throw new Error('Der Wiederherstellungslink ist nicht mehr gültig.')
      }

      const { error: updateError } =
        await supabase.auth.updateUser({ password })

      if (updateError) throw updateError

      setPassword('')
      setConfirmation('')
      setCompletedUserId(recovery.userId)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Das Passwort konnte nicht geändert werden.'
      )
    } finally {
      setLoading(false)
    }
  }

  async function backToLogin() {
    setError('')
    setLoading(true)

    try {
      const userId =
        completedUserId ??
        (recovery.status === 'ready' ? recovery.userId : null)

      if (userId) {
        const { data, error: sessionError } =
          await supabase.auth.getSession()

        if (sessionError) throw sessionError

        if (data.session?.user.id === userId) {
          const { error: signOutError } =
            await supabase.auth.signOut({
              scope: completedUserId ? 'global' : 'local'
            })

          if (signOutError) throw signOutError
        }
      }

      setCompletedUserId(null)
      setPassword('')
      setConfirmation('')
      endPasswordRecovery()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Die Abmeldung ist fehlgeschlagen.'
      )
    } finally {
      setLoading(false)
    }
  }

  if (recovery.status === 'none') {
    return <>{children}</>
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <img
          src={`${import.meta.env.BASE_URL}icon-512.png`}
          alt="FamilyHub Logo"
          style={{
            width: 110,
            height: 110,
            objectFit: 'contain',
            display: 'block',
            margin: '0 auto 16px'
          }}
        />

        <h1>FamilyHub</h1>
        <h2>Passwort zurücksetzen</h2>

        {completedUserId ? (
          <p className="auth-message" role="status">
            Dein Passwort wurde erfolgreich geändert.
            Du kannst dich jetzt mit deinem neuen Passwort anmelden.
          </p>
        ) : recovery.status === 'loading' ? (
          <p>Wiederherstellungslink wird geprüft ...</p>
        ) : recovery.status === 'invalid' ? (
          <p className="auth-error" role="alert">
            Dieser Link ist ungültig oder abgelaufen.
            Bitte fordere einen neuen Link an.
          </p>
        ) : (
          <form onSubmit={handleSubmit}>
            <p>{recovery.status === 'ready' ? recovery.email : ''}</p>

            <label>
              Neues Passwort
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </label>

            <label>
              Passwort wiederholen
              <input
                type="password"
                value={confirmation}
                onChange={e => setConfirmation(e.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </label>

            <button type="submit" disabled={loading}>
              {loading ? 'Bitte warten ...' : 'Passwort speichern'}
            </button>
          </form>
        )}

        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}

        <button
          type="button"
          className="auth-switch"
          onClick={backToLogin}
          disabled={loading || recovery.status === 'loading'}
        >
          Zur Anmeldung
        </button>
      </section>
    </main>
  )
}
