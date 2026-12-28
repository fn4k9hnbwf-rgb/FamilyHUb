
import { useState } from 'react'
import type { FormEvent } from 'react'
import { supabase, setRememberLogin } from './supabase'
import './Auth.css'

export default function Auth() {
  const [isRegister, setIsRegister] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberLogin, setRemember] = useState(true)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function handleForgotPassword() {
    setError('')
    setMessage('')

    if (!email.trim()) {
      setError('Bitte gib zuerst deine E-Mail-Adresse ein.')
      return
    }

    setLoading(true)

    try {
      const url = new URL(
        import.meta.env.BASE_URL,
        window.location.origin
      )

      url.searchParams.set('recovery', '1')

      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo: url.href }
      )

      if (error) throw error

      setMessage(
        'Falls ein Konto mit dieser E-Mail-Adresse besteht, erhältst du einen Link zum Zurücksetzen deines Passworts.'
      )
      setPassword('')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Die Anfrage konnte nicht gesendet werden.'
      )
    } finally {
      setLoading(false)
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    setMessage('')

    try {
      setRememberLogin(isRegister || rememberLogin)
      if (isRegister) {
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              display_name: name.trim()
            }
          }
        })

        if (error) throw error

        setMessage(
          'Registrierung übermittelt. Bitte prüfe dein E-Mail-Postfach. Dein Konto muss anschließend freigeschaltet werden.'
        )
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password
        })

        if (error) throw error
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Ein Fehler ist aufgetreten.'
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <img
          src={`${import.meta.env.BASE_URL}icon-512.png`}
          alt="FamilyHub Logo"
          style={{ width: 140, height: 140, objectFit: 'contain', display: 'block', margin: '0 auto 16px' }}
        />
        <h1>FamilyHub</h1>
        <p>Deine Familie. Alles an einem Ort.</p>

        <h2>
          {isRegister ? 'Konto erstellen' : 'Willkommen zurück'}
        </h2>

        <form onSubmit={handleSubmit}>
          {isRegister && (
            <label>
              Name
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                autoComplete="name"
                required
              />
            </label>
          )}

          <label>
            E-Mail-Adresse
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </label>

          <label>
            Passwort
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete={
                isRegister ? 'new-password' : 'current-password'
              }
              minLength={isRegister ? 8 : undefined}
              required
            />
          </label>

          {!isRegister && (
            <label style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              margin: '12px 0',
              cursor: 'pointer'
            }}>
              <input
                type="checkbox"
                checked={rememberLogin}
                onChange={e => setRemember(e.target.checked)}
                disabled={loading}
                style={{
                  width: 18,
                  height: 18,
                  margin: 0,
                  accentColor: '#4f46e5'
                }}
              />
              Auf diesem Gerät angemeldet bleiben
            </label>
          )}

          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}

          {message && (
            <p className="auth-message" role="status">
              {message}
            </p>
          )}

          <button type="submit" disabled={loading}>
            {loading
              ? 'Bitte warten ...'
              : isRegister
                ? 'Registrieren'
                : 'Anmelden'}
          </button>
        </form>

        {!isRegister && (
          <button
            type="button"
            className="auth-switch"
            disabled={loading}
            onClick={handleForgotPassword}
          >
            Passwort vergessen?
          </button>
        )}

        <button
          type="button"
          className="auth-switch"
          disabled={loading}
          onClick={() => {
            setIsRegister(!isRegister)
            setError('')
            setMessage('')
            setPassword('')
          }}
        >
          {isRegister
            ? 'Bereits registriert? Anmelden'
            : 'Noch kein Konto? Registrieren'}
        </button>
      </section>
    </main>
  )
}
