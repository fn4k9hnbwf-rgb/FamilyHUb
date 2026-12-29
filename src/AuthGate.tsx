
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'

import { supabase } from './supabase'
import PushSettings, { removeDevicePush } from './PushSettings'
import { clearOfflineShopping, invalidateOfflineMembership, notifyNetworkError, isNetworkError } from './offlineShopping'
import Auth from './Auth'
import Admin from './Admin'
import Organizer from './Organizer'
import FamilyAdmin from './FamilyAdmin'

import './Auth.css'

type Profile = {
  id: string
  display_name: string
  family_id: string | null
  role: 'member' | 'family_admin' | 'global_admin'
  approved: boolean
}

type Family = {
  id: string
  name: string
}

type AuthGateProps = {
  children: ReactNode
}

type View = 'organizer' | 'family' | 'admin'

const INVITATION_KEY = 'familyhub_invitation'

function readInvitation() {
  const url = new URL(window.location.href)
  const token = url.searchParams.get('invite')

  try {
    if (token && /^[a-f0-9]{64}$/.test(token)) {
      sessionStorage.setItem(INVITATION_KEY, token)
      return token
    }

    return sessionStorage.getItem(INVITATION_KEY) ?? ''
  } catch {
    return token && /^[a-f0-9]{64}$/.test(token)
      ? token
      : ''
  }
}

export default function AuthGate(_props: AuthGateProps) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [logoutError, setLogoutError] = useState('')

  const [view, setView] = useState<View>('organizer')

  const [families, setFamilies] = useState<Family[]>([])
  const [selectedFamily, setSelectedFamily] = useState('')
  const [familyError, setFamilyError] = useState('')
  const [familyMessage, setFamilyMessage] = useState('')
  const [familyBusy, setFamilyBusy] = useState(false)
  const [familiesVersion, setFamiliesVersion] = useState(0)

  const [invitationToken, setInvitationToken] =
    useState(readInvitation)

  const [invitationBusy, setInvitationBusy] = useState(false)
  const [invitationError, setInvitationError] = useState('')
  const [invitationMessage, setInvitationMessage] = useState('')

  const [profileVersion, setProfileVersion] = useState(0)

  const userId = session?.user.id ?? null

  useEffect(() => {
    const url = new URL(window.location.href)

    if (url.searchParams.has('invite')) {
      url.searchParams.delete('invite')
      window.history.replaceState(
        window.history.state,
        '',
        url.toString(),
      )
    }
  }, [])

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        setSession(newSession)
        setLoading(false)
      },
    )

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    setView('organizer')
    setFamilies([])
    setSelectedFamily('')
    setFamilyError('')
    setFamilyMessage('')
    setInvitationError('')
    setInvitationMessage('')
  }, [userId])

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
        if (error && isNetworkError(error)) notifyNetworkError(error)
        else void invalidateOfflineMembership(currentUserId, null, false).catch(() => undefined)
        setProfile(null)
        setError(
          'Dein Benutzerprofil konnte nicht geladen werden.',
        )
        return
      }

      setError('')
      setProfile(data as Profile)
      void invalidateOfflineMembership(currentUserId, data.family_id, data.approved).catch(() => undefined)
    }

    void loadProfile()

    const interval = window.setInterval(() => {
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

      window.clearInterval(interval)

      window.removeEventListener('focus', refreshProfile)
      window.removeEventListener('online', refreshProfile)

      document.removeEventListener(
        'visibilitychange',
        refreshProfile,
      )
    }
  }, [userId, profileVersion])

  const isGlobalAdmin =
    profile?.id === userId &&
    profile?.approved === true &&
    profile?.role === 'global_admin'

  const isFamilyAdmin =
    profile?.id === userId &&
    profile?.approved === true &&
    Boolean(profile?.family_id) &&
    (
      profile?.role === 'family_admin' ||
      profile?.role === 'global_admin'
    )

  const ownFamilyId = profile?.family_id ?? ''

  useEffect(() => {
    if (!isGlobalAdmin) return

    let active = true

    async function loadFamilies() {
      const { data, error } = await supabase
        .from('families')
        .select('id, name')
        .order('name')

      if (!active) return

      if (error) {
        setFamilyError(error.message)
        return
      }

      setFamilies((data ?? []) as Family[])
      setSelectedFamily(ownFamilyId)
    }

    void loadFamilies()

    return () => {
      active = false
    }
  }, [isGlobalAdmin, ownFamilyId, view, familiesVersion])

  async function logout() {
    try { await removeDevicePush() } catch {
      console.warn("FamilyHub: Push-Abo konnte nicht vollständig beendet werden.")
    }
    setLogoutError('')
    try { await clearOfflineShopping() } catch {
      setLogoutError('Offline-Kopie konnte nicht gelöscht werden. Nach der Abmeldung ist sie nicht mehr zugänglich.')
    }
    const { error } = await supabase.auth.signOut()

    if (error) {
      setLogoutError(
        'Abmeldung fehlgeschlagen. Bitte erneut versuchen.',
      )
    }
  }

  function clearInvitation() {
    try {
      sessionStorage.removeItem(INVITATION_KEY)
    } catch {
      // Browser-Speicher nicht verfügbar.
    }

    setInvitationToken('')
    setInvitationError('')
  }

  async function acceptInvitation() {
    if (!invitationToken || !userId) return

    setInvitationBusy(true)
    setInvitationError('')
    setInvitationMessage('')

    try {
      const { error } = await supabase.rpc(
        'accept_family_invitation',
        {
          p_token: invitationToken,
        },
      )

      if (error) throw error

      clearInvitation()

      setInvitationMessage(
        'Einladung angenommen. Dein Konto muss jetzt noch freigeschaltet werden.',
      )

      setProfileVersion((previous) => previous + 1)
    } catch (error) {
      setInvitationError(
        typeof error === 'object' &&
        error !== null &&
        'message' in error
          ? String(error.message)
          : 'Einladung konnte nicht angenommen werden.',
      )
    } finally {
      setInvitationBusy(false)
    }
  }

  async function saveOwnFamily() {
    if (!isGlobalAdmin || !selectedFamily) return

    if (
      ownFamilyId &&
      ownFamilyId !== selectedFamily &&
      !window.confirm(
        'Möchtest du wirklich zu einer anderen Familie wechseln?',
      )
    ) {
      return
    }

    setFamilyBusy(true)
    setFamilyError('')
    setFamilyMessage('')

    try {
      const { error } = await supabase.rpc(
        'admin_set_own_family',
        {
          p_family_id: selectedFamily,
        },
      )

      if (error) throw error

      setFamilyMessage(
        'Deine Familienzugehörigkeit wurde gespeichert.',
      )

      setProfileVersion((previous) => previous + 1)
      setView('organizer')
    } catch (error) {
      setFamilyError(
        typeof error === 'object' &&
        error !== null &&
        'message' in error
          ? String(error.message)
          : 'Familie konnte nicht gespeichert werden.',
      )
    } finally {
      setFamilyBusy(false)
    }
  }

  function statusPage(
    title: string,
    message: string,
    extra?: ReactNode,
  ) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1>FamilyHub</h1>
          <h2>{title}</h2>

          <p>{message}</p>

          {extra}

          {logoutError && (
            <p className="auth-error">
              {logoutError}
            </p>
          )}

          <button
            onClick={() =>
              setProfileVersion((previous) => previous + 1)
            }
          >
            Status aktualisieren
          </button>

          <button onClick={() => void logout()}>
            Abmelden
          </button>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1>FamilyHub</h1>
          <p>Wird geladen …</p>
        </div>
      </div>
    )
  }

  if (!session) {
    return <Auth />
  }

  if (error) {
    return statusPage('Profil nicht verfügbar', error)
  }

  if (!profile || profile.id !== userId) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1>FamilyHub</h1>
          <p>Benutzerprofil wird geladen …</p>
        </div>
      </div>
    )
  }

  if (invitationToken) {
    const canAccept =
      !profile.approved &&
      !profile.family_id &&
      profile.role === 'member'

    return statusPage(
      'Familieneinladung',
      canAccept
        ? 'Du hast eine Einladung zu einer Familie erhalten.'
        : 'Dieses Konto kann die Einladung nicht annehmen.',
      <>
        {invitationError && (
          <p className="auth-error">
            {invitationError}
          </p>
        )}

        {canAccept && (
          <button
            disabled={invitationBusy}
            onClick={() => void acceptInvitation()}
          >
            {invitationBusy
              ? 'Einladung wird geprüft …'
              : 'Einladung annehmen'}
          </button>
        )}

        <button
          disabled={invitationBusy}
          onClick={clearInvitation}
        >
          Einladung ignorieren
        </button>
      </>,
    )
  }

  if (!profile.approved) {
    return statusPage(
      'Freischaltung ausstehend',
      invitationMessage ||
        'Dein Konto wurde noch nicht freigeschaltet. Bitte warte auf die Bestätigung durch den FamilyHub-Administrator.',
    )
  }

  if (!isGlobalAdmin && !profile.family_id) {
    return statusPage(
      'Familienzuordnung ausstehend',
      'Deinem Konto wurde noch keine Familie zugeordnet.',
    )
  }

  const showingOrganizer = Boolean(profile.family_id) &&
    !(isGlobalAdmin && view === 'admin') &&
    !(isFamilyAdmin && view === 'family')

  const roleLabel = isGlobalAdmin
    ? 'Globaler Administrator'
    : isFamilyAdmin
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
          color: '#1e293b',
          borderBottom: '1px solid #e2e8f0',
        }}
      >
        <div>
          <strong>{profile.display_name}</strong>

          <div
            style={{
              fontSize: '12px',
              color: '#64748b',
            }}
          >
            {roleLabel}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            gap: '8px',
            flexWrap: 'wrap',
          }}
        >
          {profile.family_id && <PushSettings key={profile.id} userId={profile.id} familyId={profile.family_id} />}

          {!showingOrganizer && profile.family_id && (
            <button onClick={() => setView('organizer')}>
              Organizer
            </button>
          )}

          {!showingOrganizer && isFamilyAdmin && (
            <button onClick={() => setView('family')}>
              Meine Familie
            </button>
          )}

          {!showingOrganizer && isGlobalAdmin && (
            <button onClick={() => setView('admin')}>
              Globale Administration
            </button>
          )}

          <button onClick={() => void logout()}>
            Abmelden
          </button>
        </div>
      </header>

      {logoutError && (
        <p className="auth-error">{logoutError}</p>
      )}

      {isGlobalAdmin &&
      (view === 'admin' || !profile.family_id) ? (
        <>
          <section
            style={{
              maxWidth: '1400px',
              margin: '20px auto',
              padding: '24px',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              color: '#1e293b',
            }}
          >
            <h2>Meine eigene Familie</h2>

            <p>
              Wähle die Familie aus, deren Organizer du
              privat nutzen möchtest. Deine globalen
              Administratorrechte bleiben erhalten.
            </p>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '12px',
              }}
            >
              <select
                aria-label="Meine eigene Familie"
                value={selectedFamily}
                onChange={(event) =>
                  setSelectedFamily(event.target.value)
                }
                style={{
                  flex: '1',
                  minWidth: '180px',
                  padding: '12px',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  background: '#ffffff',
                  color: '#1e293b',
                }}
              >
                <option value="">
                  Familie auswählen
                </option>

                {families.map((family) => (
                  <option
                    key={family.id}
                    value={family.id}
                  >
                    {family.name}
                  </option>
                ))}
              </select>

              <button
                disabled={
                  familyBusy ||
                  !selectedFamily ||
                  selectedFamily === ownFamilyId
                }
                onClick={() => void saveOwnFamily()}
              >
                Familie speichern
              </button>
              <button onClick={() => setFamiliesVersion((v) => v + 1)}>
                Familienliste aktualisieren
              </button>
            </div>

            {families.length === 0 && (
              <p>
                Erstelle zunächst unten eine Familie.
              </p>
            )}

            {familyError && (
              <p className="auth-error">
                {familyError}
              </p>
            )}

            {familyMessage && (
              <p className="auth-message">
                {familyMessage}
              </p>
            )}
          </section>

          <Admin />
        </>
      ) : view === 'family' &&
        isFamilyAdmin &&
        profile.family_id ? (
        <FamilyAdmin
          key={`${profile.id}:${profile.family_id}`}
          familyId={profile.family_id}
          onBack={() => setView('organizer')}
        />
      ) : profile.family_id ? (
        <Organizer
          key={`${profile.id}:${profile.family_id}`}
          familyId={profile.family_id}
          userId={profile.id}
          displayName={profile.display_name}
          onOpenFamilyAdmin={isFamilyAdmin ? () => setView('family') : undefined}
          onOpenGlobalAdmin={isGlobalAdmin ? () => setView('admin') : undefined}
        />
      ) : null}
    </>
  )
}
