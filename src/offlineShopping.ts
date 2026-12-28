import { supabase, getRememberedUserId } from './supabase'
import type { ShoppingList, ShoppingItem } from './useFamilyData'

export const OFFLINE_FAILURE = 'familyhub:network-unavailable'
export const OFFLINE_CHANGED = 'familyhub:offline-shopping-changed'
const DB = 'familyhub-offline-shopping-v1'
const STORE = 'data'
const AAD = new TextEncoder().encode(DB)
const MAX_AGE = 48 * 60 * 60 * 1000

type Operation =
  | { opId: string; kind: 'add'; row: ShoppingItem }
  | { opId: string; kind: 'check'; id: string; checked: boolean }
export type ShoppingCache = {
  userId: string
  familyId: string
  savedAt: number
  lists: ShoppingList[]
  items: ShoppingItem[]
  pending: Operation[]
}
type Envelope = { revision: string; iv: ArrayBuffer; encrypted: ArrayBuffer }
let dbPromise: Promise<IDBDatabase> | undefined
let epoch = 0
let syncInFlight: Promise<void> | null = null

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    void dbPromise.catch(() => { dbPromise = undefined })
  }
  return dbPromise
}
async function readValue<T>(name: string): Promise<T | undefined> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(name)
    req.onsuccess = () => resolve(req.result as T | undefined)
    req.onerror = () => reject(req.error)
  })
}
async function deviceKey(): Promise<CryptoKey> {
  const existing = await readValue<CryptoKey>('key')
  if (existing) return existing
  const candidate = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    const req = store.get('key')
    let chosen: CryptoKey = candidate
    req.onsuccess = () => {
      if (req.result) chosen = req.result as CryptoKey
      else store.put(candidate, 'key')
    }
    tx.oncomplete = () => resolve(chosen)
    tx.onabort = tx.onerror = () => reject(tx.error)
  })
}
async function readRecord(): Promise<{ envelope?: Envelope; cache: ShoppingCache | null }> {
  const envelope = await readValue<Envelope>('cache')
  if (!envelope) return { cache: null }
  const key = await readValue<CryptoKey>('key')
  if (!key) throw new Error('Der lokale Einkaufsspeicher ist nicht verfügbar.')
  const decoded = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: envelope.iv, additionalData: AAD }, key, envelope.encrypted,
  )
  return { envelope, cache: JSON.parse(new TextDecoder().decode(decoded)) as ShoppingCache }
}
async function compareAndWrite(expected: string | undefined, next: Envelope, owner: string, generation: number): Promise<boolean> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    const req = store.get('cache')
    let written = false
    req.onsuccess = () => {
      const current = req.result as Envelope | undefined
      if (current?.revision !== expected || generation !== epoch || getRememberedUserId() !== owner) return
      store.put(next, 'cache')
      written = true
    }
    tx.oncomplete = () => resolve(written)
    tx.onabort = tx.onerror = () => reject(tx.error)
  })
}
async function mutate(owner: string, update: (cache: ShoppingCache | null) => ShoppingCache | null): Promise<ShoppingCache | null> {
  const generation = epoch
  for (let attempt = 0; attempt < 8; attempt++) {
    if (getRememberedUserId() !== owner || generation !== epoch) return null
    const { cache, envelope } = await readRecord()
    const next = update(cache)
    if (!next) return null
    const key = await deviceKey()
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: AAD }, key,
      new TextEncoder().encode(JSON.stringify(next)),
    )
    if (await compareAndWrite(envelope?.revision, { revision: crypto.randomUUID(), iv: iv.buffer, encrypted }, owner, generation)) {
      window.dispatchEvent(new Event(OFFLINE_CHANGED))
      return next
    }
  }
  throw new Error('Die lokale Liste konnte nicht gespeichert werden. Bitte erneut versuchen.')
}
export function isNetworkError(error: unknown): boolean {
  if (!navigator.onLine) return true
  const message = error instanceof Error ? error.message :
    typeof error === 'object' && error && 'message' in error ? String(error.message) : String(error)
  return /failed to fetch|fetch failed|networkerror|network error|load failed|network request failed|connection error|timeout/i.test(message)
}
export function notifyNetworkError(error: unknown) {
  if (isNetworkError(error)) window.dispatchEvent(new Event(OFFLINE_FAILURE))
}
export async function readShoppingCache(): Promise<ShoppingCache | null> {
  const owner = getRememberedUserId()
  if (!owner) return null
  const { cache } = await readRecord()
  return cache?.userId === owner ? cache : null
}
export function cacheIsFresh(cache: ShoppingCache) {
  return cache.savedAt <= Date.now() && Date.now() - cache.savedAt <= MAX_AGE
}
export async function clearOfflineShopping() {
  epoch++
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).clear()
    tx.oncomplete = () => resolve()
    tx.onabort = tx.onerror = () => reject(tx.error)
  })
  window.dispatchEvent(new Event(OFFLINE_CHANGED))
}
export async function invalidateOfflineMembership(userId: string, familyId: string | null, approved: boolean) {
  const cache = await readShoppingCache()
  if (cache?.userId === userId && (!approved || cache.familyId !== familyId)) await clearOfflineShopping()
}
export async function saveShoppingSnapshot(userId: string, familyId: string, lists: ShoppingList[], items: ShoppingItem[]) {
  if (getRememberedUserId() !== userId) return
  await mutate(userId, old => ({
    userId, familyId, savedAt: Date.now(), lists, items,
    pending: old?.userId === userId && old.familyId === familyId ? old.pending : [],
  }))
}
export function applyOperations(items: ShoppingItem[], pending: Operation[]): ShoppingItem[] {
  let next = [...items]
  for (const op of pending) {
    if (op.kind === 'add') {
      if (!next.some(item => item.id === op.row.id)) next.push(op.row)
    } else {
      next = next.map(item => item.id === op.id ? { ...item, checked: op.checked } : item)
    }
  }
  return next
}
async function queueOperation(cache: ShoppingCache, operation: Operation) {
  const result = await mutate(cache.userId, current => {
    if (!current || current.userId !== cache.userId || current.familyId !== cache.familyId || !cacheIsFresh(current)) {
      throw new Error('Bitte lade die Listen online erneut.')
    }
    return { ...current, pending: [...current.pending, operation] }
  })
  if (!result) throw new Error('Die lokale Anmeldung ist nicht mehr verfügbar.')
}
export function queueChecked(cache: ShoppingCache, id: string, checked: boolean) {
  return queueOperation(cache, { opId: crypto.randomUUID(), kind: 'check', id, checked })
}
export function queueNewItem(cache: ShoppingCache, listId: string, name: string, quantity: string) {
  const row: ShoppingItem = {
    id: crypto.randomUUID(), family_id: cache.familyId, list_id: listId,
    name: name.trim(), quantity: quantity.trim(), checked: false,
    created_at: new Date().toISOString(),
  }
  return queueOperation(cache, { opId: crypto.randomUUID(), kind: 'add', row })
}
export async function discardQueuedShopping() {
  const cache = await readShoppingCache()
  if (!cache) return
  await mutate(cache.userId, current => current && current.userId === cache.userId && current.familyId === cache.familyId ? { ...current, pending: [] } : null)
}
async function verifyAndSync(probe: boolean) {
  const cache = await readShoppingCache()
  if (!cache || (!probe && !cache.pending.length)) return
  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError) {
    if (isNetworkError(userError)) throw userError
    throw new Error('Bitte melde dich online erneut an, um Änderungen zu synchronisieren.')
  }
  if (userData.user?.id !== cache.userId) throw new Error('Die Offline-Liste gehört zu einem anderen Konto.')
  const { data: profile, error: profileError } = await supabase.from('profiles')
    .select('id, family_id, approved').eq('id', cache.userId).maybeSingle()
  if (profileError) throw profileError
  if (!profile || profile.approved !== true || profile.family_id !== cache.familyId) {
    await clearOfflineShopping()
    return
  }
  // Use one operation at a time; successful writes are acknowledged individually.
  for (;;) {
    if (!navigator.onLine) throw new Error('Keine Internetverbindung.')
    const current = await readShoppingCache()
    if (!current || current.userId !== cache.userId || current.familyId !== cache.familyId) return
    const op = current.pending[0]
    if (!op) return
    if (op.kind === 'add') {
      const { error } = await supabase.from('shopping_items')
        .upsert(op.row, { onConflict: 'id', ignoreDuplicates: true })
      if (error) throw error
    } else {
      const { data, error } = await supabase.from('shopping_items').update({ checked: op.checked })
        .eq('family_id', current.familyId).eq('id', op.id).select('id').maybeSingle()
      if (error) throw error
      if (!data) throw new Error('Ein Produkt wurde inzwischen entfernt. Offene Änderungen wurden nicht vollständig synchronisiert.')
    }
    await mutate(current.userId, latest => {
      if (!latest || latest.userId !== current.userId || latest.familyId !== current.familyId) return null
      if (!latest.pending.some(p => p.opId === op.opId)) return null
      return { ...latest, items: applyOperations(latest.items, [op]), pending: latest.pending.filter(p => p.opId !== op.opId) }
    })
  }
}
export function syncOfflineShopping(probe = false): Promise<void> {
  if (!syncInFlight) {
    const task = () => verifyAndSync(probe)
    // Web Locks prevent two open tabs from replaying the same queue concurrently.
    const run = navigator.locks ? navigator.locks.request(DB + ':sync', task) : task()
    syncInFlight = run.finally(() => { syncInFlight = null })
  }
  return syncInFlight
}
