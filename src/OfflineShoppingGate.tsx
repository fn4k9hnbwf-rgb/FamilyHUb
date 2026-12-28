import { useState, useEffect, useRef, useCallback } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { supabase } from './supabase'
import {
  readShoppingCache, cacheIsFresh, applyOperations, queueChecked, queueNewItem,
  syncOfflineShopping, discardQueuedShopping, clearOfflineShopping,
  OFFLINE_FAILURE, OFFLINE_CHANGED,
} from './offlineShopping'
import type { ShoppingCache } from './offlineShopping'
import './OfflineShopping.css'

function errorText(error: unknown): string {
  return typeof error === 'object' && error && 'message' in error ? String(error.message) : 'Ein Fehler ist aufgetreten.'
}

function OfflineShopping({ retry, syncError, openOnline, syncing }: { retry: () => void; syncError: string; openOnline: () => void; syncing: boolean }) {
  const [cache, setCache] = useState<ShoppingCache | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [listId, setListId] = useState('')
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('')
  useEffect(() => {
    let active = true
    let request = 0
    async function refresh() {
      const id = ++request
      try {
        const next = await readShoppingCache()
        if (active && id === request) {
          setCache(next)
          setListId(value => next?.lists.some(list => list.id === value) ? value : next?.lists[0]?.id ?? '')
        }
      } catch (err) {
        if (active && id === request) { setCache(null); setError(errorText(err)) }
      } finally {
        if (active && id === request) setLoading(false)
      }
    }
    void refresh()
    window.addEventListener(OFFLINE_CHANGED, refresh)
    window.addEventListener('storage', refresh)
    const timer = window.setInterval(refresh, 30000)
    return () => { active = false; window.removeEventListener(OFFLINE_CHANGED, refresh); window.removeEventListener('storage', refresh); window.clearInterval(timer) }
  }, [])

  async function act(action: () => Promise<void>) {
    setBusy(true); setError('')
    try { await action() } catch (err) { setError(errorText(err)) }
    finally { setBusy(false) }
  }
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!cache || !name.trim() || !listId || syncing) return
    await act(async () => {
      await queueNewItem(cache, listId, name, quantity)
      setName(''); setQuantity('')
    })
  }
  const fresh = cache !== null && cacheIsFresh(cache)
  const items = cache && fresh ? applyOperations(cache.items, cache.pending) : []
  return (
    <main className="offline-shop">
      <header className="offline-head">
        <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" />
        <div><h1>FamilyHub</h1><p>Einkaufslisten</p></div>
        <span className="offline-badge">Offline</span>
      </header>
      <div className="offline-notice" role="status">
        <strong>{syncing ? 'Verbindung wird geprüft …' : 'Offline-Einkaufsmodus'}</strong>
        <p>Du siehst die zuletzt online geladenen Einkaufslisten. Änderungen werden bei der nächsten Verbindung übertragen.</p>
        {cache && <p>Zuletzt geladen: {new Date(cache.savedAt).toLocaleString('de-DE')}</p>}
        {!!cache?.pending.length && <p>{cache.pending.length} offene Änderungen</p>}
        <button type="button" disabled={busy || syncing} onClick={retry}>Verbindung erneut prüfen</button>
      </div>
      {syncError && <><p className="offline-error" role="alert">{syncError}</p><button className="offline-neutral" type="button" disabled={syncing} onClick={openOnline}>Online-Anmeldung öffnen</button></>}
      {error && <p className="offline-error" role="alert">{error}</p>}
      {loading ? <p>Lokale Listen werden geladen …</p> : !cache ? (
        <section className="offline-card">
          <h2>Keine Offline-Kopie verfügbar</h2>
          <p>Öffne FamilyHub mit Internet und aktiviere „Auf diesem Gerät angemeldet bleiben“. Lade danach deine Einkaufslisten.</p>
        </section>
      ) : !fresh ? (
        <section className="offline-card"><h2>Offline-Kopie abgelaufen</h2><p>Verbinde dich mit dem Internet, um deine Berechtigung und die Listen zu aktualisieren. Offene Änderungen bleiben gespeichert.</p></section>
      ) : (
        <>
          {cache.lists.length === 0 && <section className="offline-card"><h2>Keine Einkaufslisten</h2><p>Erstelle eine Liste, wenn du wieder online bist.</p></section>}
          {cache.lists.map(list => (
            <section key={list.id} className="offline-card">
              <h2>{list.name}</h2>
              {items.filter(item => item.list_id === list.id).map(item => (
                <label key={item.id} className={`offline-item${item.checked ? ' done' : ''}`}>
                  <input type="checkbox" checked={item.checked} disabled={busy || syncing} onChange={event => void act(() => queueChecked(cache, item.id, event.target.checked))} />
                  <span>{item.name}{item.quantity && <small>{item.quantity}</small>}</span>
                </label>
              ))}
              {items.every(item => item.list_id !== list.id) && <p>Diese Liste ist leer.</p>}
            </section>
          ))}
          {!!cache.lists.length && (
            <form className="offline-card offline-add" onSubmit={add}>
              <h2>Produkt hinzufügen</h2>
              <label>Liste<select value={listId} onChange={e => setListId(e.target.value)} required>{cache.lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}</select></label>
              <label>Produkt<input required maxLength={150} value={name} onChange={e => setName(e.target.value)} /></label>
              <label>Menge (optional)<input maxLength={80} value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
              <button type="submit" disabled={busy || syncing || !name.trim()}>Hinzufügen</button>
            </form>
          )}
        </>
      )}
      {!!cache?.pending.length && syncError && <button className="offline-neutral" type="button" disabled={busy || syncing} onClick={() => {
        if (window.confirm('Alle noch nicht synchronisierten Einkaufsänderungen verwerfen?')) void act(async () => { await discardQueuedShopping(); retry() })
      }}>Offene Änderungen verwerfen</button>}
      {cache && <button className="offline-neutral" type="button" disabled={busy || syncing} onClick={() => {
        if (window.confirm('Lokale Einkaufskopie einschließlich ungesicherter Änderungen löschen?')) void act(clearOfflineShopping)
      }}>Offline-Kopie von diesem Gerät entfernen</button>}
    </main>
  )
}

export default function OfflineShoppingGate({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<'checking' | 'online' | 'offline'>(navigator.onLine ? 'checking' : 'offline')
  const [syncError, setSyncError] = useState('')
  const [syncing, setSyncing] = useState(false)
  const modeRef = useRef(mode)
  const running = useRef(false)
  const active = useRef(true)
  const setScreen = useCallback((next: typeof mode) => { modeRef.current = next; setMode(next) }, [])
  const retry = useCallback(async () => {
    if (!navigator.onLine) { setScreen('offline'); return }
    if (running.current) return
    running.current = true
    setSyncing(true)
    const wasOffline = modeRef.current === 'offline'
    try {
      let cache: ShoppingCache | null
      try { cache = await readShoppingCache() } catch {
        // Devices without working browser storage can still use the online app.
        if (active.current) setScreen('online')
        return
      }
      if (cache && (cache.pending.length || wasOffline)) {
        if (!wasOffline && active.current) setScreen('checking')
        await syncOfflineShopping(wasOffline)
      }
      if (active.current) { setSyncError(''); setScreen(navigator.onLine ? 'online' : 'offline') }
    } catch (err) {
      if (!active.current) return
      setSyncError(errorText(err))
      setScreen('offline')
    } finally { running.current = false; if (active.current) setSyncing(false) }
  }, [setScreen])
  useEffect(() => {
    active.current = true
    const offline = () => { setScreen('offline') }
    const online = () => { void retry() }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && navigator.onLine) void clearOfflineShopping().catch(() => undefined)
      if (event === 'SIGNED_IN' && navigator.onLine) window.setTimeout(online, 0)
    })
    window.addEventListener('offline', offline)
    window.addEventListener(OFFLINE_FAILURE, offline)
    window.addEventListener('online', online)
    const timer = window.setInterval(() => {
      if (modeRef.current === 'offline' && navigator.onLine && document.visibilityState === 'visible') void retry()
    }, 15000)
    void retry()
    return () => {
      active.current = false
      subscription.unsubscribe()
      window.removeEventListener('offline', offline)
      window.removeEventListener(OFFLINE_FAILURE, offline)
      window.removeEventListener('online', online)
      window.clearInterval(timer)
    }
  }, [retry, setScreen])
  if (mode === 'online') return <>{children}</>
  if (mode === 'offline') return <OfflineShopping retry={() => void retry()} syncError={syncError} syncing={syncing} openOnline={() => setScreen('online')} />
  return <main className="offline-shop"><section className="offline-card"><h1>FamilyHub</h1><p role="status">Einkaufslisten werden vorbereitet …</p></section></main>
}
