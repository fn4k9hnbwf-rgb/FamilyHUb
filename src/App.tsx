
import { useState } from "react";

type Section = "dashboard" | "calendar" | "shopping" | "tasks" | "meals" | "notes" | "trips";

const navigation: { id: Section; label: string; icon: string }[] = [
  { id: "dashboard", label: "Übersicht", icon: "⌂" },
  { id: "calendar", label: "Kalender", icon: "▦" },
  { id: "shopping", label: "Einkaufen", icon: "🛒" },
  { id: "tasks", label: "Aufgaben", icon: "☑" },
  { id: "meals", label: "Essensplaner", icon: "♨" },
  { id: "notes", label: "Notizen", icon: "▤" },
  { id: "trips", label: "Ausflüge", icon: "⌖" },
];

function App() {
  const [active, setActive] = useState<Section>("dashboard");
  const [shoppingItems, setShoppingItems] = useState([
    { id: 1, name: "Milch", done: false },
    { id: 2, name: "Brot", done: false },
    { id: 3, name: "Äpfel", done: true },
  ]);
  const [newItem, setNewItem] = useState("");
  const [tasks, setTasks] = useState([
    { id: 1, name: "Wohnzimmer aufräumen", done: false },
    { id: 2, name: "Wäsche waschen", done: false },
  ]);
  const [newTask, setNewTask] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const [event, setEvent] = useState("");
  const [meals, setMeals] = useState<string[]>([]);
  const [meal, setMeal] = useState("");
  const [trips, setTrips] = useState<string[]>([]);
  const [trip, setTrip] = useState("");

  const today = new Intl.DateTimeFormat("de-DE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  const openTasks = tasks.filter(task => !task.done).length;
  const openShopping = shoppingItems.filter(item => !item.done).length;

  function addShoppingItem() {
    if (!newItem.trim()) return;
    setShoppingItems(prev => [
      ...prev,
      { id: Date.now(), name: newItem.trim(), done: false },
    ]);
    setNewItem("");
  }

  function addTask() {
    if (!newTask.trim()) return;
    setTasks(prev => [...prev, { id: Date.now(), name: newTask.trim(), done: false }]);
    setNewTask("");
  }

    function addTextItem(value: string, setter: React.Dispatch<React.SetStateAction<string[]>>, clear: () => void) {
    if (!value.trim()) return;
    setter(prev => [...prev, value.trim()]);
    clear();
  }

  const pageTitle = navigation.find(item => item.id === active)?.label;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">F</div>
          <div>
            <strong>FamilyHub</strong>
            <span>Familienorganizer</span>
          </div>
        </div>

        <div className="nav-heading">MENÜ</div>

        <nav className="side-navigation">
          {navigation.map(item => (
            <button
              key={item.id}
              className={`nav-link ${active === item.id ? "active" : ""}`}
              onClick={() => setActive(item.id)}
            >
              <span className="nav-symbol">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="profile-avatar">F</div>
          <div>
            <strong>Meine Familie</strong>
            <span>Vorschau</span>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div>
            <span className="topbar-eyebrow">FAMILYHUB</span>
            <h1>{pageTitle}</h1>
          </div>
          <div className="date-display">{today}</div>
        </header>

        <div className="content">
          {active === "dashboard" && (
            <>
              <div className="hero">
                <div>
                  <span className="eyebrow">WILLKOMMEN BEI FAMILYHUB</span>
                  <h2>Alles im Blick.</h2>
                  <p>Organisiert euren Familienalltag gemeinsam an einem Ort.</p>
                </div>
                <div className="hero-symbol">⌂</div>
              </div>

              <div className="stats">
                <Stat icon="▦" label="Termine" value={events.length} />
                <Stat icon="☑" label="Offene Aufgaben" value={openTasks} />
                <Stat icon="🛒" label="Offene Einkäufe" value={openShopping} />
                <Stat icon="⌖" label="Ausflüge" value={trips.length} />
              </div>

              <div className="dashboard-grid">
                <Panel title="Nächste Termine">
                  {events.length ? events.map((item, index) => (
                    <SimpleRow key={index} text={item} />
                  )) : <Empty text="Noch keine Termine geplant." />}
                </Panel>

                <Panel title="Offene Aufgaben">
                  {tasks.filter(task => !task.done).map(task => (
                    <SimpleRow key={task.id} text={task.name} />
                  ))}
                  {openTasks === 0 && <Empty text="Alles erledigt!" />}
                </Panel>

                <Panel title="Einkaufsliste">
                  {shoppingItems.map(item => (
                    <SimpleRow key={item.id} text={item.name} muted={item.done} />
                  ))}
                </Panel>

                <Panel title="Essensplan">
                  {meals.length ? meals.map((item, index) => (
                    <SimpleRow key={index} text={item} />
                  )) : <Empty text="Noch keine Mahlzeiten geplant." />}
                </Panel>
              </div>
            </>
          )}

          {active === "calendar" && (
            <>
              <PageIntro title="Familienkalender" subtitle="Plant und verwaltet eure gemeinsamen Termine." />
              <Panel title="Neuen Termin hinzufügen">
                <div className="form-row">
                  <input value={event} onChange={e => setEvent(e.target.value)} placeholder="Termin eingeben..." />
                  <button className="primary-button" onClick={() =>
                    addTextItem(event, setEvents, () => setEvent(""))
                  }>Termin speichern</button>
                </div>
              </Panel>
              <Panel title="Eingetragene Termine">
                {events.length ? events.map((item, index) => (
                  <SimpleRow key={index} text={item} />
                )) : <Empty text="Noch keine Termine eingetragen." />}
              </Panel>
            </>
          )}

          {active === "shopping" && (
            <>
              <PageIntro title="Einkaufslisten" subtitle="Behalte alle Einkäufe im Blick." />
              <Panel title="Meine Einkaufsliste">
                {shoppingItems.map(item => (
                  <label className="check-row" key={item.id}>
                    <input type="checkbox" checked={item.done} onChange={() =>
                      setShoppingItems(prev => prev.map(entry =>
                        entry.id === item.id ? { ...entry, done: !entry.done } : entry
                      ))
                    } />
                    <span className={item.done ? "completed" : ""}>{item.name}</span>
                    <button className="remove-button" onClick={e => {
                      e.preventDefault();
                      setShoppingItems(prev => prev.filter(entry => entry.id !== item.id));
                    }}>×</button>
                  </label>
                ))}
                <div className="form-row">
                  <input value={newItem} onChange={e => setNewItem(e.target.value)} placeholder="Artikel hinzufügen..." onKeyDown={e => e.key === "Enter" && addShoppingItem()} />
                  <button className="primary-button" onClick={addShoppingItem}>Hinzufügen</button>
                </div>
              </Panel>
            </>
          )}

          {active === "tasks" && (
            <>
              <PageIntro title="Aufgaben & Haushalt" subtitle="Gemeinsam den Überblick behalten." />
              <Panel title="Neue Aufgabe">
                <div className="form-row">
                  <input value={newTask} onChange={e => setNewTask(e.target.value)} placeholder="Was muss erledigt werden?" onKeyDown={e => e.key === "Enter" && addTask()} />
                  <button className="primary-button" onClick={addTask}>Hinzufügen</button>
                </div>
              </Panel>
              <Panel title="Aufgaben">
                {tasks.map(task => (
                  <label className="check-row" key={task.id}>
                    <input type="checkbox" checked={task.done} onChange={() =>
                      setTasks(prev => prev.map(entry =>
                        entry.id === task.id ? { ...entry, done: !entry.done } : entry
                      ))
                    } />
                    <span className={task.done ? "completed" : ""}>{task.name}</span>
                  </label>
                ))}
              </Panel>
            </>
          )}

          {active === "meals" && (
            <>
              <PageIntro title="Essensplaner" subtitle="Was essen wir heute?" />
              <Panel title="Mahlzeit hinzufügen">
                <div className="form-row">
                  <input value={meal} onChange={e => setMeal(e.target.value)} placeholder="Mahlzeit..." />
                  <button className="primary-button" onClick={() =>
                    addTextItem(meal, setMeals, () => setMeal(""))
                  }>Speichern</button>
                </div>
              </Panel>
              <Panel title="Geplante Mahlzeiten">
                {meals.length ? meals.map((item, index) => <SimpleRow key={index} text={item} />) : <Empty text="Noch keine Mahlzeiten geplant." />}
              </Panel>
            </>
          )}

          {active === "notes" && (
            <>
              <PageIntro title="Familiennotizen" subtitle="Wichtige Gedanken und Informationen festhalten." />
              <Panel title="Neue Notiz">
                <div className="form-stack">
                  <textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Notiz eingeben..." rows={4} />
                  <button className="primary-button" onClick={() =>
                    addTextItem(note, setNotes, () => setNote(""))
                  }>Notiz speichern</button>
                </div>
              </Panel>
              <Panel title="Gespeicherte Notizen">
                {notes.length ? notes.map((item, index) => <SimpleRow key={index} text={item} />) : <Empty text="Noch keine Notizen vorhanden." />}
              </Panel>
            </>
          )}

          {active === "trips" && (
            <>
              <PageIntro title="Familienausflüge" subtitle="Plant eure nächsten gemeinsamen Erlebnisse." />
              <Panel title="Neuen Ausflug hinzufügen">
                <div className="form-row">
                  <input value={trip} onChange={e => setTrip(e.target.value)} placeholder="Name des Ausflugs..." />
                  <button className="primary-button" onClick={() =>
                    addTextItem(trip, setTrips, () => setTrip(""))
                  }>Speichern</button>
                </div>
              </Panel>
              <Panel title="Geplante Ausflüge">
                {trips.length ? trips.map((item, index) => <SimpleRow key={index} text={item} />) : <Empty text="Noch keine Ausflüge geplant." />}
              </Panel>
            </>
          )}
        </div>
      </main>

      <nav className="mobile-navigation">
        {navigation.map(item => (
          <button key={item.id} className={active === item.id ? "active" : ""} onClick={() => setActive(item.id)}>
            <span>{item.icon}</span>
            <small>{item.label}</small>
          </button>
        ))}
      </nav>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: string; label: string; value: number }) {
  return (
    <div className="stat-card">
      <span>{icon}</span>
      <div><strong>{value}</strong><small>{label}</small></div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="panel"><h3>{title}</h3>{children}</section>;
}

function SimpleRow({ text, muted = false }: { text: string; muted?: boolean }) {
  return <div className={`simple-row ${muted ? "muted" : ""}`}><span>{text}</span></div>;
}

function Empty({ text }: { text: string }) {
  return <p className="empty">{text}</p>;
}

function PageIntro({ title, subtitle }: { title: string; subtitle: string }) {
  return <div className="page-intro"><h2>{title}</h2><p>{subtitle}</p></div>;
}

export default App;
