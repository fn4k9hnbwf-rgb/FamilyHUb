
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from './supabase'
import './Admin.css'

type Family = {
  id: string
  name: string
  created_at: string
}

type User = {
  id: string
  display_name: string
  email: string | null
  family_id: string | null
  family_name: string | null
  role: 'member' | 'family_admin' | 'global_admin'
  approved: boolean
  email_confirmed: boolean
  created_at: string
}

type UserDraft = {
  family_id: string
  role: 'member' | 'family_admin'
  approved: boolean
}

export default function Admin() {
  const [users, setUsers] = useState<User[]>([])
  const [families, setFamilies] = useState<Family[]>([])
  const [drafts, setDrafts] = useState<Record<string, UserDraft>>({})
  const [familyName, setFamilyName] = useState('')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function loadData() {
    setLoading(true)
    setError('')

    try {
      const [userResult, familyResult] = await Promise.all([
        supabase.rpc('admin_list_users'),
        supabase
          .from('families')
          .select('id, name, created_at')
          .order('name')
      ])

      if (userResult.error) throw userResult.error
      if (familyResult.error) throw familyResult.error

      const loadedUsers = (userResult.data ?? []) as User[]
      const loadedFamilies = (familyResult.data ?? []) as Family[]

      setUsers(loadedUsers)
      setFamilies(loadedFamilies)

      const newDrafts: Record<string, UserDraft> = {}

      loadedUsers.forEach(user => {
        if (user.role !== 'global_admin') {
          newDrafts[user.id] = {
            family_id: user.family_id ?? '',
            role: user.role,
            approved: user.approved
          }
        }
      })

      setDrafts(newDrafts)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [])

  function getErrorMessage(err: unknown) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'message' in err
    ) {
      return String(err.message)
    }

    return 'Ein unbekannter Fehler ist aufgetreten.'
  }

  async function createFamily(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!familyName.trim() || busy) return

    setBusy(true)
    setError('')
    setMessage('')

    try {
      const { error } = await supabase.rpc(
        'admin_create_family',
        { p_name: familyName.trim() }
      )

      if (error) throw error

      setFamilyName('')
      await loadData()
      setMessage('Familie wurde erfolgreich erstellt.')
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  function updateDraft(
    userId: string,
    changes: Partial<UserDraft>
  ) {
    setDrafts(previous => ({
      ...previous,
      [userId]: {
        ...previous[userId],
        ...changes
      }
    }))
  }

  async function saveUser(userId: string) {
    const draft = drafts[userId]

    if (!draft || busy) return

    setError('')
    setMessage('')

    if (draft.approved && !draft.family_id) {
      setError('Bitte zuerst eine Familie auswählen.')
      return
    }

    setBusy(true)

    try {
      const { error } = await supabase.rpc(
        'admin_update_user',
        {
          p_user_id: userId,
          p_family_id: draft.family_id || null,
          p_role: draft.role,
          p_approved: draft.approved
        }
      )

      if (error) throw error

      await loadData()
      setMessage('Benutzer wurde erfolgreich aktualisiert.')
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  function roleName(role: User['role']) {
    switch (role) {
      case 'global_admin':
        return 'Globaler Administrator'
      case 'family_admin':
        return 'Familienadministrator'
      default:
        return 'Familienmitglied'
    }
  }

  const pendingCount = users.filter(
    user => !user.approved
  ).length

  const approvedCount = users.filter(
    user => user.approved
  ).length

  const filteredUsers = users.filter(user => {
    const query = search.trim().toLowerCase()

    const matchesSearch = [
      user.display_name,
      user.email ?? '',
      user.family_name ?? ''
    ].some(value => value.toLowerCase().includes(query))

    const matchesFilter =
      filter === 'all' ||
      (filter === 'pending' && !user.approved) ||
      (filter === 'approved' && user.approved)

    return matchesSearch && matchesFilter
  })

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <h1>FamilyHub Administration</h1>
          <p>Globale Benutzer- und Familienverwaltung</p>
        </div>

        <button
          type="button"
          className="admin-secondary-button"
          disabled={loading || busy}
          onClick={() => {
            setMessage('')
            void loadData()
          }}
        >
          Aktualisieren
        </button>
      </header>

      {error && (
        <div className="admin-error" role="alert">
          {error}
        </div>
      )}

      {message && (
        <div className="admin-success" role="status">
          {message}
        </div>
      )}

      {loading ? (
        <section className="admin-panel">
          <p>Verwaltungsdaten werden geladen ...</p>
        </section>
      ) : (
        <>
          <section className="admin-stats">
            <article className="admin-stat">
              <span>Benutzer</span>
              <strong>{users.length}</strong>
            </article>

            <article className="admin-stat">
              <span>Familien</span>
              <strong>{families.length}</strong>
            </article>

            <article className="admin-stat">
              <span>Freischaltung ausstehend</span>
              <strong>{pendingCount}</strong>
            </article>

            <article className="admin-stat">
              <span>Freigeschaltet</span>
              <strong>{approvedCount}</strong>
            </article>
          </section>

          <section className="admin-panel">
            <h2>Familienverwaltung</h2>

            <form
              className="admin-family-form"
              onSubmit={createFamily}
            >
              <input
                type="text"
                aria-label="Familienname"
                placeholder="Name der neuen Familie"
                value={familyName}
                maxLength={100}
                onChange={event =>
                  setFamilyName(event.target.value)
                }
                required
                disabled={busy}
              />

              <button
                type="submit"
                disabled={busy || !familyName.trim()}
              >
                + Familie erstellen
              </button>
            </form>

            {families.length === 0 ? (
              <p>Noch keine Familien vorhanden.</p>
            ) : (
              <div className="admin-family-list">
                {families.map(family => (
                  <article
                    className="admin-family-item"
                    key={family.id}
                  >
                    <strong>{family.name}</strong>
                    <span>
                      {
                        users.filter(
                          user => user.family_id === family.id
                        ).length
                      } zugeordnete Benutzer
                    </span>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="admin-panel">
            <h2>Benutzerverwaltung</h2>

            <div className="admin-filters">
              <input
                type="search"
                aria-label="Benutzer suchen"
                placeholder="Name, E-Mail oder Familie suchen"
                value={search}
                onChange={event =>
                  setSearch(event.target.value)
                }
              />

              <select
                aria-label="Benutzerstatus filtern"
                value={filter}
                onChange={event =>
                  setFilter(event.target.value)
                }
              >
                <option value="all">
                  Alle Benutzer
                </option>
                <option value="pending">
                  Nicht freigeschaltet
                </option>
                <option value="approved">
                  Freigeschaltet
                </option>
              </select>
            </div>

            <div className="admin-user-list">
              {filteredUsers.length === 0 && (
                <p>Keine passenden Benutzer gefunden.</p>
              )}

              {filteredUsers.map(user => {
                const draft = drafts[user.id]

                return (
                  <article
                    className="admin-user-card"
                    key={user.id}
                  >
                    <div className="admin-user-header">
                      <div>
                        <h3>{user.display_name}</h3>
                        <p>{user.email ?? 'Keine E-Mail-Adresse'}</p>
                      </div>

                      <span
                        className={
                          user.approved
                            ? 'admin-badge active'
                            : 'admin-badge pending'
                        }
                      >
                        {user.approved
                          ? 'Freigeschaltet'
                          : 'Nicht freigeschaltet'}
                      </span>
                    </div>

                    <div className="admin-user-info">
                      <span>
                        Rolle: {roleName(user.role)}
                      </span>
                      <span>
                        Familie: {user.family_name ?? 'Keine'}
                      </span>
                      <span>
                        E-Mail: {user.email_confirmed
                          ? 'Bestätigt'
                          : 'Nicht bestätigt'}
                      </span>
                      <span>
                        Registriert: {
                          new Date(
                            user.created_at
                          ).toLocaleDateString('de-DE')
                        }
                      </span>
                    </div>

                    {user.role === 'global_admin' ? (
                      <p className="admin-protected">
                        Geschütztes Administratorkonto
                      </p>
                    ) : draft && (
                      <div className="admin-user-editor">
                        <label>
                          Familienzuordnung
                          <select
                            value={draft.family_id}
                            disabled={busy}
                            onChange={event =>
                              updateDraft(user.id, {
                                family_id: event.target.value
                              })
                            }
                          >
                            <option value="">
                              Keine Familie
                            </option>

                            {families.map(family => (
                              <option
                                key={family.id}
                                value={family.id}
                              >
                                {family.name}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label>
                          Benutzerrolle
                          <select
                            value={draft.role}
                            disabled={busy}
                            onChange={event =>
                              updateDraft(user.id, {
                                role: event.target.value as
                                  UserDraft['role']
                              })
                            }
                          >
                            <option value="member">
                              Familienmitglied
                            </option>
                            <option value="family_admin">
                              Familienadministrator
                            </option>
                          </select>
                        </label>

                        <label className="admin-checkbox">
                          <input
                            type="checkbox"
                            checked={draft.approved}
                            disabled={busy}
                            onChange={event =>
                              updateDraft(user.id, {
                                approved: event.target.checked
                              })
                            }
                          />
                          Konto freischalten
                        </label>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void saveUser(user.id)
                          }
                        >
                          Änderungen speichern
                        </button>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          </section>
        </>
      )}
    </main>
  )
}
