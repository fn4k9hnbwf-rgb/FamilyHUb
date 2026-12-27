
import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useFamilyData } from './useFamilyData'
import type {
  CalendarEvent,
  MealPlan,
  Note,
} from './useFamilyData'
import './Organizer.css'

type OrganizerProps = {
  familyId: string
  userId: string
  displayName: string
  onOpenFamilyAdmin?: () => void
  onOpenGlobalAdmin?: () => void
}

type Page =
  | 'dashboard'
  | 'calendar'
  | 'shopping'
  | 'tasks'
  | 'meals'
  | 'notes'
  | 'outings'

const navigation: {
  id: Page
  icon: string
  label: string
}[] = [
  { id: 'dashboard', icon: '⌂', label: 'Übersicht' },
  { id: 'calendar', icon: '📅', label: 'Kalender' },
  { id: 'shopping', icon: '🛒', label: 'Einkaufen' },
  { id: 'tasks', icon: '✓', label: 'Aufgaben' },
  { id: 'meals', icon: '🍽️', label: 'Essensplaner' },
  { id: 'notes', icon: '📝', label: 'Notizen' },
  { id: 'outings', icon: '📍', label: 'Ausflüge' },
]

const mealLabels: Record<MealPlan['meal_type'], string> = {
  breakfast: 'Frühstück',
  lunch: 'Mittagessen',
  dinner: 'Abendessen',
  snack: 'Snack',
}

function dateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatDate(value: string) {
  return new Date(`${value.slice(0, 10)}T12:00:00`)
    .toLocaleDateString('de-DE')
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString('de-DE', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function safeWebsite(value: string) {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol)
      ? url.href
      : null
  } catch {
    return null
  }
}

function Panel({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <section className="fh-panel">
      <h2>{title}</h2>
      {children}
    </section>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="fh-empty">{children}</p>
}

function DeleteButton({
  onClick,
  disabled = false,
}: {
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className="fh-delete"
      disabled={disabled}
      onClick={() => {
        if (window.confirm('Eintrag wirklich löschen?')) {
          onClick()
        }
      }}
    >
      Löschen
    </button>
  )
}

export default function Organizer({
  familyId,
  userId,
  displayName,
  onOpenFamilyAdmin,
  onOpenGlobalAdmin,
}: OrganizerProps) {
  const {
    data,
    loading,
    saving,
    connected,
    error,
    reload,
    createItem,
    updateItem,
    deleteItem,
    respondToOuting,
    clearError,
  } = useFamilyData(familyId, userId)

  const [page, setPage] = useState<Page>('dashboard')
  const [month, setMonth] = useState(new Date())
  const [selectedDate, setSelectedDate] = useState(
    dateKey(new Date()),
  )

  // Kalender
  const [eventTitle, setEventTitle] = useState('')
  const [eventTime, setEventTime] = useState('09:00')
  const [eventDescription, setEventDescription] = useState('')
  const [eventLocation, setEventLocation] = useState('')
  const [eventImportant, setEventImportant] = useState(false)
  const [eventAllDay, setEventAllDay] = useState(false)

  // Einkaufslisten
  const [listName, setListName] = useState('')
  const [selectedList, setSelectedList] = useState('')
  const [itemName, setItemName] = useState('')
  const [itemQuantity, setItemQuantity] = useState('')

  // Aufgaben
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDescription, setTaskDescription] = useState('')
  const [taskMember, setTaskMember] = useState('')
  const [taskDate, setTaskDate] = useState('')
  const [taskImportant, setTaskImportant] = useState(false)

  // Essensplaner
  const [mealTitle, setMealTitle] = useState('')
  const [mealDate, setMealDate] = useState(dateKey(new Date()))
  const [mealType, setMealType] =
    useState<MealPlan['meal_type']>('dinner')
  const [mealDescription, setMealDescription] = useState('')

  // Notizen
  const [noteTitle, setNoteTitle] = useState('')
  const [noteContent, setNoteContent] = useState('')
  const [editingNote, setEditingNote] = useState<string | null>(null)

  // Ausflüge
  const [outingTitle, setOutingTitle] = useState('')
  const [outingLocation, setOutingLocation] = useState('')
  const [outingWebsite, setOutingWebsite] = useState('')
  const [outingDescription, setOutingDescription] = useState('')
  const [outingDate, setOutingDate] = useState(dateKey(new Date()))
  const [outingTime, setOutingTime] = useState('10:00')

  const today = dateKey(new Date())

  const activeList = data.shopping_lists.find(
    (list) => list.id === selectedList,
  ) ?? data.shopping_lists[0]

  const activeItems = data.shopping_items.filter(
    (item) => item.list_id === activeList?.id,
  )

  const openTasks = data.tasks.filter((task) => !task.completed)
  const openItems = data.shopping_items.filter((item) => !item.checked)

  const upcomingEvents = data.calendar_events.filter(
    (event) => dateKey(new Date(event.ends_at ?? event.starts_at)) >= today,
  )

  const upcomingOutings = data.outings.filter(
    (outing) => dateKey(new Date(outing.starts_at)) >= today,
  )

  function memberName(id: string | null) {
    return data.members.find((member) => member.id === id)
      ?.display_name ?? 'Nicht zugewiesen'
  }

  async function addEvent(event: FormEvent) {
    event.preventDefault()
    if (!eventTitle.trim()) return

    const success = await createItem('calendar_events', {
      title: eventTitle.trim(),
      description: eventDescription.trim(),
      location: eventLocation.trim(),
      starts_at: new Date(
        `${selectedDate}T${eventAllDay ? '00:00' : eventTime}`,
      ).toISOString(),
      important: eventImportant,
      all_day: eventAllDay,
    })

    if (success) {
      setEventTitle('')
      setEventDescription('')
      setEventLocation('')
      setEventImportant(false)
      setEventAllDay(false)
    }
  }

  async function addList(event: FormEvent) {
    event.preventDefault()
    if (!listName.trim()) return

    if (await createItem('shopping_lists', {
      name: listName.trim(),
    })) {
      setListName('')
    }
  }

  async function addShoppingItem(event: FormEvent) {
    event.preventDefault()
    if (!activeList || !itemName.trim()) return

    if (await createItem('shopping_items', {
      list_id: activeList.id,
      name: itemName.trim(),
      quantity: itemQuantity.trim(),
      checked: false,
    })) {
      setItemName('')
      setItemQuantity('')
    }
  }

  async function addTask(event: FormEvent) {
    event.preventDefault()
    if (!taskTitle.trim()) return

    if (await createItem('tasks', {
      title: taskTitle.trim(),
      description: taskDescription.trim(),
      assigned_to: taskMember || null,
      due_date: taskDate || null,
      important: taskImportant,
      completed: false,
    })) {
      setTaskTitle('')
      setTaskDescription('')
      setTaskMember('')
      setTaskDate('')
      setTaskImportant(false)
    }
  }

  async function addMeal(event: FormEvent) {
    event.preventDefault()
    if (!mealTitle.trim()) return

    if (await createItem('meal_plans', {
      title: mealTitle.trim(),
      meal_date: mealDate,
      meal_type: mealType,
      description: mealDescription.trim(),
    })) {
      setMealTitle('')
      setMealDescription('')
    }
  }

  async function saveNote(event: FormEvent) {
    event.preventDefault()
    if (!noteTitle.trim()) return

    const values = {
      title: noteTitle.trim(),
      content: noteContent.trim(),
    }

    const success = editingNote
      ? await updateItem('notes', editingNote, values)
      : await createItem('notes', values)

    if (success) {
      setNoteTitle('')
      setNoteContent('')
      setEditingNote(null)
    }
  }

  function editNote(note: Note) {
    setEditingNote(note.id)
    setNoteTitle(note.title)
    setNoteContent(note.content)
  }

  async function addOuting(event: FormEvent) {
    event.preventDefault()
    if (!outingTitle.trim()) return

    if (outingWebsite.trim() && !safeWebsite(outingWebsite.trim())) {
      window.alert('Bitte eine gültige Website mit https:// eingeben.')
      return
    }

    if (await createItem('outings', {
      title: outingTitle.trim(),
      location: outingLocation.trim(),
      website: outingWebsite.trim(),
      description: outingDescription.trim(),
      starts_at: new Date(
        `${outingDate}T${outingTime}`,
      ).toISOString(),
    })) {
      setOutingTitle('')
      setOutingLocation('')
      setOutingWebsite('')
      setOutingDescription('')
    }
  }

  function eventCard(event: CalendarEvent) {
    return (
      <article
        className={`fh-item ${event.important ? 'fh-important' : ''}`}
        key={event.id}
      >
        <div>
          <strong>{event.title}</strong>
          <small>
            {event.all_day
              ? `${formatDate(dateKey(new Date(event.starts_at)))} · Ganztägig`
              : formatDateTime(event.starts_at)}
          </small>
          {event.location && <p>📍 {event.location}</p>}
          {event.description && <p>{event.description}</p>}
        </div>

        <DeleteButton
          disabled={saving}
          onClick={() => void deleteItem('calendar_events', event.id)}
        />
      </article>
    )
  }

  function renderDashboard() {
    return (
      <>
        <div className="fh-welcome">
          <span>DEIN FAMILIENORGANIZER</span>
          <h1>Hallo, {displayName}!</h1>
          <p>
            {new Date().toLocaleDateString('de-DE', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </p>
        </div>

        <div className="fh-stats">
          {[
            {
              label: 'Anstehende Termine',
              value: upcomingEvents.length,
              target: 'calendar' as Page,
            },
            {
              label: 'Offene Einkäufe',
              value: openItems.length,
              target: 'shopping' as Page,
            },
            {
              label: 'Offene Aufgaben',
              value: openTasks.length,
              target: 'tasks' as Page,
            },
            {
              label: 'Geplante Ausflüge',
              value: upcomingOutings.length,
              target: 'outings' as Page,
            },
          ].map((stat) => (
            <button
              className="fh-stat"
              key={stat.label}
              onClick={() => setPage(stat.target)}
            >
              <strong>{stat.value}</strong>
              <span>{stat.label}</span>
            </button>
          ))}
        </div>

        <div className="fh-dashboard-grid">
          <Panel title="Nächste Termine">
            {upcomingEvents.length === 0 && (
              <Empty>Keine anstehenden Termine.</Empty>
            )}
            {upcomingEvents.slice(0, 4).map((event) => (
              <div className="fh-summary" key={event.id}>
                <strong>{event.title}</strong>
                <small>
                  {event.all_day
                    ? formatDate(dateKey(new Date(event.starts_at)))
                    : formatDateTime(event.starts_at)}
                </small>
              </div>
            ))}
            <button onClick={() => setPage('calendar')}>
              Zum Kalender
            </button>
          </Panel>

          <Panel title="Offene Aufgaben">
            {openTasks.length === 0 && (
              <Empty>Keine offenen Aufgaben.</Empty>
            )}
            {openTasks.slice(0, 5).map((task) => (
              <div className="fh-summary" key={task.id}>
                <strong>{task.title}</strong>
                <small>{memberName(task.assigned_to)}</small>
              </div>
            ))}
            <button onClick={() => setPage('tasks')}>
              Zu den Aufgaben
            </button>
          </Panel>

          <Panel title="Einkaufslisten">
            {data.shopping_lists.length === 0 && (
              <Empty>Noch keine Einkaufslisten.</Empty>
            )}
            {data.shopping_lists.map((list) => (
              <div className="fh-summary" key={list.id}>
                <strong>{list.name}</strong>
                <small>
                  {openItems.filter(
                    (item) => item.list_id === list.id,
                  ).length} offene Artikel
                </small>
              </div>
            ))}
            <button onClick={() => setPage('shopping')}>
              Zum Einkaufen
            </button>
          </Panel>

          <Panel title="Heute auf dem Speiseplan">
            {data.meal_plans.filter(
              (meal) => meal.meal_date === today,
            ).length === 0 && (
              <Empty>Noch nichts geplant.</Empty>
            )}
            {data.meal_plans.filter(
              (meal) => meal.meal_date === today,
            ).map((meal) => (
              <div className="fh-summary" key={meal.id}>
                <strong>{meal.title}</strong>
                <small>{mealLabels[meal.meal_type]}</small>
              </div>
            ))}
            <button onClick={() => setPage('meals')}>
              Zum Essensplaner
            </button>
          </Panel>

          <Panel title="Familiennotizen">
            {data.notes.length === 0 && (
              <Empty>Noch keine Notizen.</Empty>
            )}
            {data.notes.slice(0, 3).map((note) => (
              <div className="fh-summary" key={note.id}>
                <strong>{note.pinned ? '📌 ' : ''}{note.title}</strong>
                <small>{note.content.slice(0, 100)}</small>
              </div>
            ))}
            <button onClick={() => setPage('notes')}>
              Zu den Notizen
            </button>
          </Panel>

          <Panel title="Nächste Ausflüge">
            {upcomingOutings.length === 0 && (
              <Empty>Noch keine Ausflüge geplant.</Empty>
            )}
            {upcomingOutings.slice(0, 3).map((outing) => (
              <div className="fh-summary" key={outing.id}>
                <strong>{outing.title}</strong>
                <small>{formatDateTime(outing.starts_at)}</small>
              </div>
            ))}
            <button onClick={() => setPage('outings')}>
              Zu den Ausflügen
            </button>
          </Panel>
        </div>
      </>
    )
  }

  function renderCalendar() {
    const year = month.getFullYear()
    const monthIndex = month.getMonth()
    const firstDay = new Date(year, monthIndex, 1)
    const offset = (firstDay.getDay() + 6) % 7
    const days = new Date(year, monthIndex + 1, 0).getDate()

    const selectedEvents = data.calendar_events.filter(
      (event) => dateKey(new Date(event.starts_at)) === selectedDate,
    )

    return (
      <>
        <h1>Kalender</h1>

        <Panel title="Monatsübersicht">
          <div className="fh-calendar-header">
            <button onClick={() => setMonth(
              new Date(year, monthIndex - 1, 1),
            )}>←</button>

            <strong>
              {month.toLocaleDateString('de-DE', {
                month: 'long',
                year: 'numeric',
              })}
            </strong>

            <button onClick={() => setMonth(
              new Date(year, monthIndex + 1, 1),
            )}>→</button>
          </div>

          <div className="fh-calendar-grid">
            {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(
              (day) => (
                <div className="fh-weekday" key={day}>{day}</div>
              ),
            )}

            {Array.from({ length: offset }, (_, index) => (
              <div key={`empty-${index}`} className="fh-calendar-empty" />
            ))}

            {Array.from({ length: days }, (_, index) => {
              const day = index + 1
              const key = dateKey(new Date(year, monthIndex, day))
              const events = data.calendar_events.filter(
                (event) => dateKey(new Date(event.starts_at)) === key,
              )

              return (
                <button
                  key={key}
                  className={[
                    'fh-calendar-day',
                    key === today ? 'fh-today' : '',
                    key === selectedDate ? 'fh-selected' : '',
                  ].join(' ')}
                  onClick={() => setSelectedDate(key)}
                >
                  <span>{day}</span>

                  {events.slice(0, 3).map((event) => (
                    <small
                      key={event.id}
                      className={
                        event.important
                          ? 'fh-event-important'
                          : 'fh-event-label'
                      }
                    >
                      {event.title}
                    </small>
                  ))}

                  {events.length > 3 && (
                    <small>+{events.length - 3} weitere</small>
                  )}
                </button>
              )
            })}
          </div>
        </Panel>

        <Panel title={`Termine am ${formatDate(selectedDate)}`}>
          {selectedEvents.length === 0 && (
            <Empty>Keine Termine an diesem Tag.</Empty>
          )}
          {selectedEvents.map(eventCard)}
        </Panel>

        <Panel title="Neuer Termin">
          <form className="fh-form" onSubmit={addEvent}>
            <label>
              Titel
              <input required value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)} />
            </label>

            <label>
              Datum
              <input type="date" required value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value)
                  if (e.target.value) {
                    setMonth(new Date(`${e.target.value}T12:00:00`))
                  }
                }} />
            </label>

            {!eventAllDay && (
              <label>
                Uhrzeit
                <input type="time" required value={eventTime}
                  onChange={(e) => setEventTime(e.target.value)} />
              </label>
            )}

            <label>
              Ort
              <input value={eventLocation}
                onChange={(e) => setEventLocation(e.target.value)} />
            </label>

            <label className="fh-wide">
              Beschreibung
              <textarea value={eventDescription}
                onChange={(e) => setEventDescription(e.target.value)} />
            </label>

            <label className="fh-checkbox">
              <input type="checkbox" checked={eventAllDay}
                onChange={(e) => setEventAllDay(e.target.checked)} />
              Ganztägig
            </label>

            <label className="fh-checkbox">
              <input type="checkbox" checked={eventImportant}
                onChange={(e) => setEventImportant(e.target.checked)} />
              Wichtiger Termin
            </label>

            <button disabled={saving}>Termin speichern</button>
          </form>
        </Panel>
      </>
    )
  }

  function renderShopping() {
    return (
      <>
        <h1>Einkaufen</h1>

        <Panel title="Einkaufslisten">
          <form className="fh-inline-form" onSubmit={addList}>
            <input required placeholder="Name der neuen Liste"
              value={listName}
              onChange={(e) => setListName(e.target.value)} />
            <button disabled={saving}>Liste erstellen</button>
          </form>

          <div className="fh-tabs">
            {data.shopping_lists.map((list) => (
              <button
                key={list.id}
                className={activeList?.id === list.id ? 'active' : ''}
                onClick={() => setSelectedList(list.id)}
              >
                {list.name}
              </button>
            ))}
          </div>
        </Panel>

        {activeList ? (
          <Panel title={activeList.name}>
            <form className="fh-inline-form" onSubmit={addShoppingItem}>
              <input required placeholder="Artikel"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)} />

              <input placeholder="Menge"
                value={itemQuantity}
                onChange={(e) => setItemQuantity(e.target.value)} />

              <button disabled={saving}>Hinzufügen</button>
            </form>

            {activeItems.length === 0 && (
              <Empty>Diese Einkaufsliste ist leer.</Empty>
            )}

            {[...activeItems].sort(
              (a, b) => Number(a.checked) - Number(b.checked),
            ).map((item) => (
              <article className="fh-item" key={item.id}>
                <label className={`fh-checkbox ${item.checked ? 'fh-done' : ''}`}>
                  <input
                    type="checkbox"
                    checked={item.checked}
                    disabled={saving}
                    onChange={(e) => void updateItem(
                      'shopping_items',
                      item.id,
                      { checked: e.target.checked },
                    )}
                  />
                  <span>
                    {item.name}
                    {item.quantity && ` · ${item.quantity}`}
                  </span>
                </label>

                <DeleteButton disabled={saving}
                  onClick={() => void deleteItem('shopping_items', item.id)} />
              </article>
            ))}

            <p className="fh-muted">
              {activeItems.filter((item) => item.checked).length}
              {' von '}{activeItems.length} Artikeln erledigt
            </p>

            <DeleteButton disabled={saving}
              onClick={() => void deleteItem('shopping_lists', activeList.id)} />
          </Panel>
        ) : (
          <Empty>Erstelle deine erste Einkaufsliste.</Empty>
        )}
      </>
    )
  }

  function renderTasks() {
    return (
      <>
        <h1>Aufgaben & Haushalt</h1>

        <Panel title="Neue Aufgabe">
          <form className="fh-form" onSubmit={addTask}>
            <label>
              Aufgabe
              <input required value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)} />
            </label>

            <label>
              Zuständig
              <select value={taskMember}
                onChange={(e) => setTaskMember(e.target.value)}>
                <option value="">Nicht zugewiesen</option>
                {data.members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.display_name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Fällig am
              <input type="date" value={taskDate}
                onChange={(e) => setTaskDate(e.target.value)} />
            </label>

            <label className="fh-checkbox">
              <input type="checkbox" checked={taskImportant}
                onChange={(e) => setTaskImportant(e.target.checked)} />
              Wichtige Aufgabe
            </label>

            <label className="fh-wide">
              Beschreibung
              <textarea value={taskDescription}
                onChange={(e) => setTaskDescription(e.target.value)} />
            </label>

            <button disabled={saving}>Aufgabe erstellen</button>
          </form>
        </Panel>

        <Panel title={`Alle Aufgaben (${openTasks.length} offen)`}>
          {data.tasks.length === 0 && (
            <Empty>Noch keine Aufgaben vorhanden.</Empty>
          )}

          {[...data.tasks].sort(
            (a, b) => Number(a.completed) - Number(b.completed),
          ).map((task) => (
            <article
              className={`fh-item ${task.important ? 'fh-important' : ''}`}
              key={task.id}
            >
              <div>
                <label className={`fh-checkbox ${task.completed ? 'fh-done' : ''}`}>
                  <input type="checkbox"
                    checked={task.completed}
                    disabled={saving}
                    onChange={(e) => void updateItem(
                      'tasks', task.id, { completed: e.target.checked },
                    )} />
                  <strong>{task.title}</strong>
                </label>

                <small>
                  {memberName(task.assigned_to)}
                  {task.due_date && ` · ${formatDate(task.due_date)}`}
                </small>

                {task.description && <p>{task.description}</p>}
              </div>

              <DeleteButton disabled={saving}
                onClick={() => void deleteItem('tasks', task.id)} />
            </article>
          ))}
        </Panel>
      </>
    )
  }

  function renderMeals() {
    return (
      <>
        <h1>Essensplaner</h1>

        <Panel title="Mahlzeit planen">
          <form className="fh-form" onSubmit={addMeal}>
            <label>
              Gericht
              <input required value={mealTitle}
                onChange={(e) => setMealTitle(e.target.value)} />
            </label>

            <label>
              Datum
              <input type="date" required value={mealDate}
                onChange={(e) => setMealDate(e.target.value)} />
            </label>

            <label>
              Mahlzeit
              <select value={mealType}
                onChange={(e) => setMealType(
                  e.target.value as MealPlan['meal_type'],
                )}>
                {Object.entries(mealLabels).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </label>

            <label className="fh-wide">
              Beschreibung oder Rezept
              <textarea value={mealDescription}
                onChange={(e) => setMealDescription(e.target.value)} />
            </label>

            <button disabled={saving}>Mahlzeit speichern</button>
          </form>
        </Panel>

        <Panel title="Speiseplan">
          {data.meal_plans.length === 0 && (
            <Empty>Noch keine Mahlzeiten geplant.</Empty>
          )}

          {[...new Set(data.meal_plans.map(
            (meal) => meal.meal_date,
          ))].sort().map((date) => (
            <div className="fh-meal-day" key={date}>
              <h3>{formatDate(date)}</h3>

              {data.meal_plans.filter(
                (meal) => meal.meal_date === date,
              ).map((meal) => (
                <article className="fh-item" key={meal.id}>
                  <div>
                    <small>{mealLabels[meal.meal_type]}</small>
                    <strong>{meal.title}</strong>
                    {meal.description && <p>{meal.description}</p>}
                  </div>

                  <DeleteButton disabled={saving}
                    onClick={() => void deleteItem('meal_plans', meal.id)} />
                </article>
              ))}
            </div>
          ))}
        </Panel>
      </>
    )
  }

  function renderNotes() {
    return (
      <>
        <h1>Notizen</h1>

        <Panel title={editingNote ? 'Notiz bearbeiten' : 'Neue Notiz'}>
          <form className="fh-form" onSubmit={saveNote}>
            <label className="fh-wide">
              Titel
              <input required value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)} />
            </label>

            <label className="fh-wide">
              Inhalt
              <textarea rows={5} value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)} />
            </label>

            <button disabled={saving}>Notiz speichern</button>

            {editingNote && (
              <button type="button" onClick={() => {
                setEditingNote(null)
                setNoteTitle('')
                setNoteContent('')
              }}>
                Abbrechen
              </button>
            )}
          </form>
        </Panel>

        <div className="fh-notes-grid">
          {data.notes.map((note) => (
            <article className="fh-note" key={note.id}>
              <h3>{note.pinned ? '📌 ' : ''}{note.title}</h3>
              <p>{note.content}</p>

              <div className="fh-actions">
                <button onClick={() => editNote(note)}>
                  Bearbeiten
                </button>

                <button disabled={saving}
                  onClick={() => void updateItem(
                    'notes', note.id, { pinned: !note.pinned },
                  )}>
                  {note.pinned ? 'Loslösen' : 'Anheften'}
                </button>

                <DeleteButton disabled={saving}
                  onClick={() => void deleteItem('notes', note.id)} />
              </div>
            </article>
          ))}
        </div>

        {data.notes.length === 0 && (
          <Empty>Noch keine Notizen vorhanden.</Empty>
        )}
      </>
    )
  }

  function renderOutings() {
    return (
      <>
        <h1>Familienausflüge</h1>

        <Panel title="Neuen Ausflug planen">
          <form className="fh-form" onSubmit={addOuting}>
            <label>
              Name
              <input required value={outingTitle}
                onChange={(e) => setOutingTitle(e.target.value)} />
            </label>

            <label>
              Ort
              <input value={outingLocation}
                onChange={(e) => setOutingLocation(e.target.value)} />
            </label>

            <label>
              Datum
              <input type="date" required value={outingDate}
                onChange={(e) => setOutingDate(e.target.value)} />
            </label>

            <label>
              Uhrzeit
              <input type="time" required value={outingTime}
                onChange={(e) => setOutingTime(e.target.value)} />
            </label>

            <label className="fh-wide">
              Website
              <input type="url" placeholder="https://"
                value={outingWebsite}
                onChange={(e) => setOutingWebsite(e.target.value)} />
            </label>

            <label className="fh-wide">
              Beschreibung
              <textarea value={outingDescription}
                onChange={(e) => setOutingDescription(e.target.value)} />
            </label>

            <button disabled={saving}>Ausflug speichern</button>
          </form>
        </Panel>

        {data.outings.length === 0 && (
          <Empty>Noch keine Ausflüge geplant.</Empty>
        )}

        {data.outings.map((outing) => {
          const responses = data.outing_responses.filter(
            (response) => response.outing_id === outing.id,
          )

          const ownResponse = responses.find(
            (response) => response.user_id === userId,
          )?.response

          const website = safeWebsite(outing.website)

          return (
            <Panel title={outing.title} key={outing.id}>
              <p>{formatDateTime(outing.starts_at)}</p>
              {outing.location && <p>📍 {outing.location}</p>}
              {outing.description && <p>{outing.description}</p>}

              {website && (
                <a href={website} target="_blank" rel="noopener noreferrer">
                  Website besuchen
                </a>
              )}

              <h3>Deine Teilnahme</h3>

              <div className="fh-actions">
                {([
                  ['yes', 'Dabei'],
                  ['maybe', 'Vielleicht'],
                  ['no', 'Nicht dabei'],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    disabled={saving}
                    className={ownResponse === value ? 'active' : ''}
                    onClick={() => void respondToOuting(outing.id, value)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <h3>Familienmitglieder</h3>

              {data.members.map((member) => {
                const response = responses.find(
                  (item) => item.user_id === member.id,
                )?.response

                return (
                  <div className="fh-item" key={member.id}>
                    <strong>{member.display_name}</strong>
                    <span>
                      {response === 'yes' ? '✓ Dabei'
                        : response === 'no' ? '✕ Nicht dabei'
                        : response === 'maybe' ? 'Vielleicht'
                        : 'Noch offen'}
                    </span>
                  </div>
                )
              })}

              <DeleteButton disabled={saving}
                onClick={() => void deleteItem('outings', outing.id)} />
            </Panel>
          )
        })}
      </>
    )
  }

  function renderPage() {
    switch (page) {
      case 'dashboard': return renderDashboard()
      case 'calendar': return renderCalendar()
      case 'shopping': return renderShopping()
      case 'tasks': return renderTasks()
      case 'meals': return renderMeals()
      case 'notes': return renderNotes()
      case 'outings': return renderOutings()
    }
  }

  return (
    <div className="fh-layout">
      <aside className="fh-sidebar">
        <div className="fh-brand">
          <img
            src={`${import.meta.env.BASE_URL}icon-192.png`}
            alt="FamilyHub Logo"
            style={{ width: 64, height: 64, objectFit: 'contain', borderRadius: 14, marginBottom: 8 }}
          />
          <strong>FamilyHub</strong>
          <small>Gemeinsam organisiert.</small>
        </div>

        <nav className="fh-navigation" aria-label="Hauptnavigation">
          {navigation.map((item) => (
            <button
              key={item.id}
              className={page === item.id ? 'active' : ''}
              aria-current={page === item.id ? 'page' : undefined}
              onClick={() => setPage(item.id)}
            >
              <span>{item.icon}</span>
              {item.label}
            </button>
          ))}
          {onOpenFamilyAdmin && (
            <button type="button" onClick={onOpenFamilyAdmin}>
              <span>👥</span>
              Meine Familie
            </button>
          )}
          {onOpenGlobalAdmin && (
            <button type="button" onClick={onOpenGlobalAdmin}>
              <span>⚙️</span>
              Globale Administration
            </button>
          )}
        </nav>

        <div className="fh-connection">
          <span className={connected ? 'fh-online' : 'fh-offline'} />
          {connected ? 'Live verbunden' : 'Live-Verbindung ausstehend'}
        </div>
      </aside>

      <main className="fh-main">
        <div className="fh-toolbar">
          <small>
            {saving ? 'Speichern …' : 'Familienbereich'}
          </small>

          <button onClick={() => {
            clearError()
            void reload()
          }}>
            Aktualisieren
          </button>
        </div>

        {error && (
          <div className="fh-error" role="alert">
            <span>{error}</span>
            <button onClick={clearError}>Schließen</button>
          </div>
        )}

        {loading ? (
          <div className="fh-loading">
            Familieninhalte werden geladen …
          </div>
        ) : renderPage()}
      </main>
    </div>
  )
}
