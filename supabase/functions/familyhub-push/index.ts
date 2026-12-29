import webpush from 'npm:web-push@3.6.7'
import { timingSafeEqual } from 'node:crypto'
import { Buffer } from 'node:buffer'

const json = (body: object, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const uuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)

// Only vetted browser push providers; never send requests to arbitrary endpoints.
function allowedEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 4096) return false
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase()
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      (host === 'fcm.googleapis.com' || host === 'android.googleapis.com' ||
        host === 'web.push.apple.com' || host.endsWith('.push.apple.com') ||
        host === 'updates.push.services.mozilla.com' || host.endsWith('.push.services.mozilla.com') ||
        host.endsWith('.notify.windows.com'))
  } catch { return false }
}
function authorized(request: Request) {
  const expected = Deno.env.get('FAMILYHUB_PUSH_HOOK_SECRET')
  const supplied = request.headers.get('x-familyhub-hook-secret')
  if (!expected || !supplied) return false
  const a = Buffer.from(expected), b = Buffer.from(supplied)
  return a.length === b.length && timingSafeEqual(a, b)
}
Deno.serve(async request => {
  if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405)
  // JWT verification is disabled on this internal function; the random server-only secret is mandatory.
  if (!authorized(request)) return json({ error: 'unauthorized' }, 401)
  try {
    const { kind, id, actor } = await request.json()
    if ((kind !== 'important' && kind !== 'outing') || !uuid(id) || (actor !== null && !uuid(actor))) {
      return json({ error: 'invalid event' }, 400)
    }
    const url = Deno.env.get('SUPABASE_URL')
    const namedKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}') as Record<string, string>
    const serviceKey = namedKeys.default || Object.values(namedKeys).find(value => value.startsWith('sb_secret_')) || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const vapidPublic = Deno.env.get('FAMILYHUB_VAPID_PUBLIC')
    const vapidPrivate = Deno.env.get('FAMILYHUB_VAPID_PRIVATE')
    if (!url || !serviceKey || !vapidPublic || !vapidPrivate) throw new Error('missing configuration')
    // Modern secret keys go in apikey only; legacy service-role JWTs also use Authorization.
    const headers: Record<string, string> = { apikey: serviceKey }
    if (!serviceKey.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + serviceKey
    async function rest<T>(table: string, params: Record<string, string>, method = 'GET'): Promise<T> {
      const endpoint = new URL('/rest/v1/' + table, url)
      endpoint.search = new URLSearchParams(params).toString()
      const response = await fetch(endpoint, { method, headers, signal: AbortSignal.timeout(6000) })
      if (!response.ok) throw new Error('Database operation failed')
      return (method === 'DELETE' ? null : await response.json()) as T
    }
    const records = await rest<{ id: string; family_id: string; important?: boolean }[]>(
      kind === 'important' ? 'calendar_events' : 'outings',
      { select: kind === 'important' ? 'id,family_id,important' : 'id,family_id', id: 'eq.' + id, limit: '1' },
    )
    const record = records[0]
    if (!record || !uuid(record.family_id) || (kind === 'important' && record.important !== true)) return json({ sent: 0 })
    const members = await rest<{ id: string }[]>('profiles', {
      select: 'id', family_id: 'eq.' + record.family_id, approved: 'eq.true',
    })
    const recipients = members.map(member => member.id).filter(userId => uuid(userId) && userId !== actor)
    if (!recipients.length) return json({ sent: 0 })
    const devices = await rest<{ endpoint: string; user_id: string; p256dh: string; auth: string }[]>('familyhub_push_subscriptions', {
      select: 'endpoint,user_id,p256dh,auth', family_id: 'eq.' + record.family_id,
      user_id: 'in.(' + recipients.join(',') + ')',
    })
    webpush.setVapidDetails('https://fn4k9hnbwf-rgb.github.io/FamilyHUb/', vapidPublic, vapidPrivate)
    let sent = 0, failed = 0
    await Promise.all((devices ?? []).map(async device => {
      if (!allowedEndpoint(device.endpoint)) { failed++; return }
      try {
        await webpush.sendNotification(
          { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
          JSON.stringify({ kind, id }),
          { TTL: 3600, urgency: 'normal', timeout: 5000 },
        )
        sent++
      } catch (error) {
        failed++
        const code = typeof error === 'object' && error && 'statusCode' in error ? error.statusCode : undefined
        if (code === 404 || code === 410) {
          await rest('familyhub_push_subscriptions', { endpoint: 'eq.' + device.endpoint, user_id: 'eq.' + device.user_id }, 'DELETE').catch(() => undefined)
        }
      }
    }))
    console.log(JSON.stringify({ kind, sent, failed }))
    return json({ sent, failed })
  } catch {
    // Do not log event contents, tokens, endpoints or keys.
    console.error('FamilyHub push failed')
    return json({ error: 'notification delivery failed' }, 500)
  }
})
