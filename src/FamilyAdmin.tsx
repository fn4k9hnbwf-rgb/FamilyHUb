
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from './supabase'
import './FamilyAdmin.css'

type FamilyAdminProps = {
  familyId: string
  onBack: () => void
}

type Family = {
  id: string
  name: string
}

type Member = {
  id: string
  display_name: string
  email: string | null
  role: 'member' | 'family_admin'
  approved: boolean
  created_at: string
}

type Invitation = {
  id: string
  email: string
  created_at: string
  expires_at: string
  accepted_at: string | null
  revoked_at: string | null
  status: 'pending' | 'accepted' | 'expired' | 'revoked'
}

type CreatedInvitation = {
  email: string
  link: string
  expiresAt: string
}

const statusLabels: Record<Invitation['status'], string> = {
  pending: 'Offen',
  accepted: 'Angenommen',
  expired: 'Abgelaufen',
  revoked: 'Widerrufen',
}

function formatDate(value: string) {
  return new Date(value).toLocaleString('de-DE', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function errorMessage(error: unknown) {
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error
  ) {
    return String(error.message)
  }

  return 'Ein unerwarteter Fehler ist aufgetreten.'
}

export default function FamilyAdmin({
  familyId,
  onBack,
}: FamilyAdminProps) {
  const [family, setFamily] = useState<Family | null>(null)
  const [familyName, setFamilyName] = useState('')
  const [members, setMembers] = useState<Member[]>([])
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [memberNames, setMemberNames] =
    useState<Record<string, string>>({})

  const [invitationEmail, setInvitationEmail] = useState('')
  const [createdInvitation, setCreatedInvitation] =
    useState<CreatedInvitation | null>(null)

  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function loadData() {
    setLoading(true)
    setError('')

    try {
      const [
        familyResult,
        membersResult,
        invitationsResult,
      ] = await Promise.all([
        supabase
          .from('families')
          .select('id, name')
          .eq('id', familyId)
          .single(),

        supabase.rpc('family_admin_list_members'),

        supabase.rpc('list_family_invitations', {
          p_family_id: familyId,
        }),
      ])

      if (familyResult.error) throw familyResult.error
      if (membersResult.error) throw membersResult.error
      if (invitationsResult.error) throw invitationsResult.error

      const loadedFamily = familyResult.data as Family
      const loadedMembers = (membersResult.data ?? []) as Member[]

      setFamily(loadedFamily)
      setFamilyName(loadedFamily.name)
      setMembers(loadedMembers)

      setInvitations(
        (invitationsResult.data ?? []) as Invitation[],
      )

      setMemberNames(
        Object.fromEntries(
          loadedMembers.map((member) => [
            member.id,
            member.display_name,
          ]),
        ),
      )
    } catch (error) {
      setError(errorMessage(error))
      setFamily(null)
      setMembers([])
      setInvitations([])
      setMemberNames({})
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [familyId])

  async function runAction(
    action: () => Promise<void>,
  ) {
    setBusy(true)
    setError('')
    setMessage('')

    try {
      await action()
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function renameFamily(event: FormEvent) {
    event.preventDefault()

    if (!familyName.trim()) return

    await runAction(async () => {
      const { error } = await supabase.rpc(
        'family_admin_rename_family',
        {
          p_name: familyName.trim(),
        },
      )

      if (error) throw error

      await loadData()
      setMessage('Familienname wurde gespeichert.')
    })
  }

  async function renameMember(memberId: string) {
    const name = memberNames[memberId]?.trim()

    if (!name) return

    await runAction(async () => {
      const { error } = await supabase.rpc(
        'family_admin_rename_member',
        {
          p_user_id: memberId,
          p_display_name: name,
        },
      )

      if (error) throw error

      await loadData()
      setMessage('Name wurde gespeichert.')
    })
  }

  async function createInvitation(event: FormEvent) {
    event.preventDefault()

    const email = invitationEmail.trim().toLowerCase()

    if (!email) return

    setCreatedInvitation(null)

    await runAction(async () => {
      const { data, error } = await supabase.rpc(
        'create_family_invitation',
        {
          p_family_id: familyId,
          p_email: email,
        },
      )

      if (error) throw error

      const invitation = Array.isArray(data)
        ? data[0]
        : data

      if (!invitation?.invitation_token) {
        throw new Error(
          'Der Einladungslink konnte nicht erstellt werden.',
        )
      }

      const url = new URL(
        import.meta.env.BASE_URL,
        window.location.origin,
      )

      url.searchParams.set(
        'invite',
        invitation.invitation_token,
      )

      setCreatedInvitation({
        email,
        link: url.toString(),
        expiresAt: invitation.expires_at,
      })

      setInvitationEmail('')

      await loadData()

      setMessage('Einladung wurde erstellt.')
    })
  }

  async function revokeInvitation(invitationId: string) {
    if (!window.confirm(
      'Diese Einladung wirklich widerrufen?',
    )) {
      return
    }

    await runAction(async () => {
      const { error } = await supabase.rpc(
        'revoke_family_invitation',
        {
          p_invitation_id: invitationId,
        },
      )

      if (error) throw error

      setCreatedInvitation(null)

      await loadData()

      setMessage('Einladung wurde widerrufen.')
    })
  }

  async function copyInvitation() {
    if (!createdInvitation) return

    try {
      await navigator.clipboard.writeText(
        createdInvitation.link,
      )

      setError('')
      setMessage('Einladungslink wurde kopiert.')
    } catch {
      setError(
        'Bitte den Einladungslink manuell kopieren.',
      )
    }
  }

  function emailLink() {
    if (!createdInvitation) return ''

    const subject = 'Einladung zu FamilyHub'

    const body = [
      'Hallo!',
      '',
      `Du wurdest zur Familie ${family?.name ?? ''} eingeladen.`,
      '',
      'Mit diesem Link kannst du FamilyHub beitreten:',
      '',
      createdInvitation.link,
      '',
      `Die Einladung ist gültig bis ${formatDate(
        createdInvitation.expiresAt,
      )}.`,
      '',
      'Bitte registriere dich mit der eingeladenen E-Mail-Adresse.',
      'Nach der Registrierung muss dein Konto noch freigeschaltet werden.',
      '',
      'Viele Grüße',
    ].join('\n')

    return (
      `mailto:${encodeURIComponent(createdInvitation.email)}` +
      `?subject=${encodeURIComponent(subject)}` +
      `&body=${encodeURIComponent(body)}`
    )
  }

  const approvedMembers = members.filter(
    (member) => member.approved,
  ).length

  const pendingMembers = members.filter(
    (member) => !member.approved,
  ).length

  const openInvitations = invitations.filter(
    (invitation) => invitation.status === 'pending',
  ).length

  return (
    <main className="fa-page">
      <header className="fa-header">
        <div>
          <span className="fa-eyebrow">
            FAMILYHUB VERWALTUNG
          </span>

          <h1>Meine Familie</h1>

          <p>
            Verwalte deine Familie und lade neue
            Familienmitglieder ein.
          </p>
        </div>

        <div className="fa-actions">
          <button
            className="fa-secondary"
            disabled={busy || loading}
            onClick={() => void loadData()}
          >
            Aktualisieren
          </button>

          <button onClick={onBack}>
            Zurück zum Organizer
          </button>
        </div>
      </header>

      {error && (
        <div className="fa-error" role="alert">
          {error}
        </div>
      )}

      {message && (
        <div className="fa-success" role="status">
          {message}
        </div>
      )}

      {loading ? (
        <section className="fa-panel">
          <p>Familienverwaltung wird geladen …</p>
        </section>
      ) : !family ? (
        <section className="fa-panel">
          <p>Die Familie konnte nicht geladen werden.</p>

          <button onClick={() => void loadData()}>
            Erneut versuchen
          </button>
        </section>
      ) : (
        <>
          <div className="fa-stats">
            <article>
              <strong>{approvedMembers}</strong>
              <span>Aktive Mitglieder</span>
            </article>

            <article>
              <strong>{pendingMembers}</strong>
              <span>Freischaltung ausstehend</span>
            </article>

            <article>
              <strong>{openInvitations}</strong>
              <span>Offene Einladungen</span>
            </article>
          </div>

          <section className="fa-panel">
            <h2>Familieneinstellungen</h2>

            <form
              className="fa-form"
              onSubmit={renameFamily}
            >
              <label>
                Familienname

                <input
                  required
                  maxLength={100}
                  value={familyName}
                  onChange={(event) =>
                    setFamilyName(event.target.value)
                  }
                />
              </label>

              <button
                disabled={
                  busy ||
                  !familyName.trim() ||
                  familyName.trim() === family.name
                }
              >
                Speichern
              </button>
            </form>
          </section>

          <section className="fa-panel">
            <h2>Familienmitglieder</h2>

            {members.length === 0 && (
              <p className="fa-empty">
                Keine Familienmitglieder vorhanden.
              </p>
            )}

            <div className="fa-member-list">
              {members.map((member) => (
                <article
                  className="fa-member"
                  key={member.id}
                >
                  <div className="fa-member-header">
                    <div className="fa-avatar">
                      {member.display_name
                        .slice(0, 1)
                        .toUpperCase()}
                    </div>

                    <div className="fa-member-details">
                      <strong>{member.display_name}</strong>

                      <small>
                        {member.email ?? 'Keine E-Mail-Adresse'}
                      </small>

                      <small>
                        {member.role === 'family_admin'
                          ? 'Familienadministrator'
                          : 'Familienmitglied'}
                      </small>
                    </div>

                    <span
                      className={
                        member.approved
                          ? 'fa-badge fa-active'
                          : 'fa-badge fa-pending'
                      }
                    >
                      {member.approved
                        ? 'Freigeschaltet'
                        : 'Ausstehend'}
                    </span>
                  </div>

                  {member.role === 'member' ? (
                    <div className="fa-form">
                      <label>
                        Anzeigename

                        <input
                          maxLength={100}
                          value={memberNames[member.id] ?? ''}
                          onChange={(event) =>
                            setMemberNames((previous) => ({
                              ...previous,
                              [member.id]: event.target.value,
                            }))
                          }
                        />
                      </label>

                      <button
                        disabled={
                          busy ||
                          !memberNames[member.id]?.trim() ||
                          memberNames[member.id]?.trim() ===
                            member.display_name
                        }
                        onClick={() =>
                          void renameMember(member.id)
                        }
                      >
                        Speichern
                      </button>
                    </div>
                  ) : (
                    <p className="fa-muted">
                      Geschütztes Administratorkonto
                    </p>
                  )}
                </article>
              ))}
            </div>

            <p className="fa-muted">
              Freischaltungen und Änderungen der Benutzerrollen
              erfolgen durch den globalen FamilyHub-Administrator.
            </p>
          </section>

          <section className="fa-panel">
            <h2>Familienmitglied einladen</h2>

            <p>
              Erstelle einen persönlichen Einladungslink.
              Die Einladung ist sieben Tage gültig.
            </p>

            <form
              className="fa-form"
              onSubmit={createInvitation}
            >
              <label>
                E-Mail-Adresse

                <input
                  type="email"
                  required
                  maxLength={254}
                  placeholder="name@beispiel.de"
                  value={invitationEmail}
                  onChange={(event) =>
                    setInvitationEmail(event.target.value)
                  }
                />
              </label>

              <button disabled={busy}>
                Einladung erstellen
              </button>
            </form>

            {createdInvitation && (
              <div className="fa-invitation-result">
                <h3>Dein Einladungslink</h3>

                <p>{createdInvitation.email}</p>

                <input
                  aria-label="Einladungslink"
                  readOnly
                  value={createdInvitation.link}
                  onFocus={(event) =>
                    event.target.select()
                  }
                />

                <p className="fa-muted">
                  Gültig bis{' '}
                  {formatDate(createdInvitation.expiresAt)}
                </p>

                <div className="fa-actions">
                  <button
                    onClick={() => void copyInvitation()}
                  >
                    Link kopieren
                  </button>

                  <a
                    className="fa-mail-button"
                    href={emailLink()}
                  >
                    Per E-Mail versenden
                  </a>

                  <button
                    className="fa-secondary"
                    onClick={() =>
                      setCreatedInvitation(null)
                    }
                  >
                    Schließen
                  </button>
                </div>

                <p className="fa-muted">
                  Kopiere oder versende den Link jetzt.
                  Er kann später nicht erneut angezeigt werden.
                </p>
              </div>
            )}
          </section>

          <section className="fa-panel">
            <h2>Einladungsübersicht</h2>

            {invitations.length === 0 && (
              <p className="fa-empty">
                Noch keine Einladungen erstellt.
              </p>
            )}

            {invitations.map((invitation) => (
              <article
                className="fa-invitation"
                key={invitation.id}
              >
                <div>
                  <strong>{invitation.email}</strong>

                  <small>
                    Erstellt: {formatDate(invitation.created_at)}
                  </small>

                  <small>
                    Gültig bis: {formatDate(invitation.expires_at)}
                  </small>

                  {invitation.accepted_at && (
                    <small>
                      Angenommen:{' '}
                      {formatDate(invitation.accepted_at)}
                    </small>
                  )}
                </div>

                <div className="fa-actions">
                  <span
                    className={
                      `fa-badge fa-${invitation.status}`
                    }
                  >
                    {statusLabels[invitation.status]}
                  </span>

                  {invitation.status === 'pending' && (
                    <button
                      className="fa-danger"
                      disabled={busy}
                      onClick={() =>
                        void revokeInvitation(invitation.id)
                      }
                    >
                      Widerrufen
                    </button>
                  )}
                </div>
              </article>
            ))}
          </section>
        </>
      )}
    </main>
  )
}
