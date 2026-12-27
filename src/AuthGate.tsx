
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import Auth from './Auth'
import Admin from './Admin'
import Organizer from './Organizer'
import './Auth.css'

type Profile = {
  id: string
  display_name: string
  family_id: string | null
  role: 'member' | 'family_admin' | 'global_admin'
  approved: boolean
}

type AuthGateProps = {
  children: ReactNode
}

export default function AuthGate(_props: AuthGateProps) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [logoutError, setLogoutError] = useState('')

  const userId = session?.user.id ?? null

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
      setLoading(false)
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    let active = true
    let requestId = 0

    setProfile(null)
    setError('')

    if (!userId) return

    const currentUserId = userId

    async function loadProfile() {
      const currentRequest = ++requestId

      const { data, error } = await supabase
        .from('profiles')
        .select('id, display_name, family_id, role, approved')
        .eq('id', currentUserId)
        .single()

      if (!active || currentRequest !== requestId) return

      if (error || !data) {
        setProfile(null)
        setError('Dein Benutzerprofil konnte nicht geladen werden.')
        return
      }

      setError('')
      setProfile(data as Profile)
    }

    void loadProfile()

    // Änderungen der Benutzerrechte regelmäßig prüfen.
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadProfile()
      }
    }, 15000)

    function refreshProfile() {
      if (document.visibilityState === 'visible') {
        void loadProfile()
      }
    }

    window.addEventListener('focus', refreshProfile)
    window.addEventListener('online', refreshProfile)
    document.addEventListener(
      'visibilitychange',
      refreshProfile,
    )

    return () => {
      active = false
      clearInterval(interval)

      window.removeEventListener('focus', refreshProfile)
      window.removeEventListener('online', refreshProfile)
      document.removeEventListener(
        'visibilitychange',
        refreshProfile,
      )
    }
  }, [userId])

  async function logout() {
    setLogoutError('')

    const { error } = await supabase.auth.signOut()

    if (error) {
      setLogoutError(
        'Abmeldung fehlgeschlagen. Bitte erneut versuchen.',
      )
    }
  }

  function statusPage(title: string, message: string) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <h1>FamilyHub</h1>
          <h2>{title}</h2>
          <p>{message}</p>

          {logoutError && (
            <p className="auth-error" role="alert">
              {logoutError}
            </p>
          )}

          <button onClick={() => window.location.reload()}>
            Erneut prüfen
          </button>

          <button className="auth-switch" onClick={logout}>
            Abmelden
          </button>
        </section>
      </main>
    )
  }

  if (loading) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <h1>FamilyHub</h1>
          <p>FamilyHub wird geladen …</p>
        </section>
      </main>
    )
  }

  if (!session) {
    return <Auth />
  }

  if (error) {
    return statusPage('Verbindungsfehler', error)
  }

  if (!profile || profile.id !== userId) {
    return statusPage(
      'Profil wird geladen',
      'Deine Benutzerdaten werden überprüft.',
    )
  }

  if (!profile.approved) {
    return statusPage(
      'Freischaltung ausstehend',
      'Dein Konto ist momentan nicht freigeschaltet. Bitte wende dich an den FamilyHub-Administrator.',
    )
  }

  if (profile.role !== 'global_admin' && !profile.family_id) {
    return statusPage(
      'Familienzuordnung ausstehend',
      'Dein Konto wurde freigeschaltet, aber noch keiner Familie zugeordnet.',
    )
  }

  const roleLabel =
    profile.role === 'global_admin'
      ? 'Globaler Administrator'
      : profile.role === 'family_admin'
        ? 'Familienadministrator'
        : 'Familienmitglied'

  return (
    <>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          padding: '12px 20px',
          background: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          color: '#334155',
        }}
      >
        <div>
          <strong>{profile.display_name}</strong>

          <span
            style={{
              marginLeft: '12px',
              fontSize: '13px',
              color: '#64748b',
            }}
          >
            {roleLabel}
          </span>
        </div>

        <button
          onClick={logout}
          style={{
            background: '#4f46e5',
            color: '#ffffff',
            border: 'none',
            borderRadius: '8px',
            padding: '10px 16px',
            cursor: 'pointer',
          }}
        >
          Abmelden
        </button>

        {logoutError && (
          <p role="alert">{logoutError}</p>
        )}
      </header>

      {profile.role === 'global_admin' ? (
        <Admin />
      ) : profile.family_id ? (
        <Organizer
          key={`${profile.id}:${profile.family_id}`}
          familyId={profile.family_id}
          userId={profile.id}
          displayName={profile.display_name}
        />
      ) : null}
    </>
  )
}
