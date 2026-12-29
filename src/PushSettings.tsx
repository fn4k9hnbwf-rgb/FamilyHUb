import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import './PushSettings.css'

// This is a public VAPID key, not a credential.
const PUBLIC_KEY = 'BHs5PecmRKvv-rZ5Pekmd0No-K0WJYkIMypRRp8ibsytXqPdWuJQ3U76aCE4JxVAFGEd6NJVyhrNXpvlM-IVfvY'
const OWNER_KEY = 'familyhub-push-owner-v1'

function explain(error: unknown) {
  return typeof error === 'object' && error && 'message' in error
    ? String(error.message) : 'Ein Fehler ist aufgetreten.'
}
function urlBytes(value: string) {
  const b64 = (value + '='.repeat((4 - value.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(b64), char => char.charCodeAt(0))
}
async function registration() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error('Push wird hier nicht unterstützt. Auf dem iPhone FamilyHub zum Home-Bildschirm hinzufügen und dort öffnen.')
  }
  const reg = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL)
  if (!reg?.active) throw new Error('FamilyHub einmal online neu laden, dann erneut versuchen.')
  return reg
}
function getOwner() {
  try { return localStorage.getItem(OWNER_KEY) } catch { return null }
}
function setOwner(owner: string | null) {
  try {
    if (owner) localStorage.setItem(OWNER_KEY, owner)
    else localStorage.removeItem(OWNER_KEY)
  } catch { /* browser storage is optional */ }
}

export async function removeDevicePush() {
  if (!('serviceWorker' in navigator)) return
  const reg = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL)
  const sub = await reg?.pushManager?.getSubscription()
  if (!sub) { setOwner(null); return }
  // If either the browser or server revokes the subscription, delivery stops.
  const endpoint = sub.endpoint
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 3500)
  try {
    const [browserResult, serverResult] = await Promise.allSettled([
      sub.unsubscribe(),
      supabase.from('familyhub_push_subscriptions')
        .delete().eq('endpoint', endpoint).abortSignal(controller.signal),
    ])
    const browserRevoked = browserResult.status === 'fulfilled' && browserResult.value
    const serverRevoked = serverResult.status === 'fulfilled' && !serverResult.value.error
    if (!browserRevoked && !serverRevoked) throw new Error('Push-Abo konnte nicht beendet werden. Bitte erneut versuchen.')
    setOwner(null)
  } finally { clearTimeout(timer) }
}

export default function PushSettings({ userId, familyId }: { userId: string; familyId: string }) {
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    let active = true
    setEnabled(false)
    void (async () => {
      try {
        const reg = await registration()
        const sub = await reg.pushManager.getSubscription()
        if (!sub || Notification.permission !== 'granted' || getOwner() !== userId) return
        const { data, error } = await supabase.from('familyhub_push_subscriptions')
          .select('endpoint').eq('endpoint', sub.endpoint).eq('user_id', userId).eq('family_id', familyId).maybeSingle()
        if (error) throw error
        if (active) setEnabled(!!data)
      } catch { /* user can request activation explicitly */ }
    })()
    return () => { active = false }
  }, [userId, familyId])

  async function toggle() {
    setBusy(true); setMessage('')
    try {
      if (enabled) {
        await removeDevicePush()
        setEnabled(false)
        setMessage('Benachrichtigungen auf diesem Gerät deaktiviert.')
        return
      }
      if (!('Notification' in window) || !('PushManager' in window)) {
        throw new Error('Auf dem iPhone FamilyHub zum Home-Bildschirm hinzufügen; auf Android in einem Browser mit Push-Unterstützung öffnen.')
      }
      // Request permission from the direct button interaction (important on iOS).
      const permission = Notification.permission === 'granted'
        ? 'granted' : await Notification.requestPermission()
      if (permission !== 'granted') throw new Error('Bitte Benachrichtigungen in den Geräteeinstellungen erlauben.')
      const reg = await registration()
      let sub = await reg.pushManager.getSubscription()
      if (sub && getOwner() !== userId) {
        const removed = await sub.unsubscribe()
        if (!removed && await reg.pushManager.getSubscription()) throw new Error('Altes Push-Abo konnte nicht beendet werden.')
        sub = null
      }
      sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBytes(PUBLIC_KEY) })
      const json = sub.toJSON()
      if (!json.keys?.p256dh || !json.keys.auth) throw new Error('Push-Schlüssel fehlen.')
      const { error } = await supabase.from('familyhub_push_subscriptions').upsert({
        endpoint: sub.endpoint,
        user_id: userId,
        family_id: familyId,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      }, { onConflict: 'endpoint' })
      if (error) {
        // Do not leave an unregistered subscription thinking notifications are enabled.
        await sub.unsubscribe().catch(() => false)
        setOwner(null)
        throw error
      }
      setOwner(userId)
      setEnabled(true)
      setMessage('Benachrichtigungen auf diesem Gerät aktiviert.')
    } catch (error) { setMessage(explain(error)) }
    finally { setBusy(false) }
  }
  return (
    <div className="fh-push-settings">
      <button type="button" className="fh-push-button" onClick={() => void toggle()} disabled={busy} aria-pressed={enabled}>
        {busy ? 'Bitte warten …' : enabled ? '🔔 Benachrichtigungen: An' : '🔕 Benachrichtigungen aktivieren'}
      </button>
      {message && <small className="fh-push-message" role="status">{message}</small>}
    </div>
  )
}
