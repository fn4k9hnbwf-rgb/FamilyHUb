import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

const dist = 'dist'
async function walk(dir, base = '') {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const relative = `${base}${entry.name}`
    if (entry.isDirectory()) files.push(...await walk(join(dir, entry.name), relative + '/'))
    else if (entry.isFile() && relative !== 'sw.js' && !relative.endsWith('.map')) files.push(relative)
  }
  return files
}
const files = (await walk(dist)).sort()
if (!files.includes('index.html')) throw new Error('dist/index.html fehlt.')
const hash = createHash('sha256')
for (const file of files) hash.update(file).update(await readFile(join(dist, file)))
const version = hash.digest('hex').slice(0, 20)
const worker = `const CACHE = 'familyhub-static-${version}';
const ROOT = self.registration.scope;
const ASSETS = ${JSON.stringify(files)}.map(path => new URL(path, ROOT).href);
const INDEX = new URL('index.html', ROOT).href;
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS.map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('familyhub-static-') && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(ROOT)) return;
  const url = new URL(request.url);
  if (request.mode === 'navigate') {
    // Never cache login/recovery URLs or Supabase responses. Use the fixed app shell only.
    event.respondWith((async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      try { return await fetch(request, { signal: controller.signal }); }
      catch { return (await caches.match(INDEX, { cacheName: CACHE })) || Response.error(); }
      finally { clearTimeout(timeout); }
    })());
  } else if (ASSETS.includes(url.href)) {
    event.respondWith((async () => (await caches.match(url.href, { cacheName: CACHE })) || fetch(request))());
  }
});\n`;
await writeFile(join(dist, 'sw.js'), worker + "self.addEventListener('push', event => {\n  let payload;\n  try { payload = event.data && event.data.json(); } catch { payload = null; }\n  // Generic lock-screen messages: no personal event names or dates.\n  const kind = payload && payload.kind;\n  const title = kind === 'important' ? 'Wichtiger Termin' : kind === 'outing' ? 'Neuer Familienausflug' : 'FamilyHub';\n  const body = kind === 'important' ? 'Ein wichtiger Termin wurde hinzugefügt.' : kind === 'outing' ? 'Ein neuer Ausflug wartet auf deine Abstimmung.' : 'Es gibt Neuigkeiten in FamilyHub.';\n  const tag = payload && typeof payload.id === 'string' ? 'familyhub-' + payload.id : 'familyhub';\n  event.waitUntil(self.registration.showNotification(title, {\n    body, tag, icon: new URL('icon-192.png', ROOT).href,\n    data: { url: ROOT }\n  }));\n});\nself.addEventListener('notificationclick', event => {\n  event.notification.close();\n  event.waitUntil((async () => {\n    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });\n    const target = windows.find(client => client.url.startsWith(ROOT));\n    if (target) { await target.focus(); return; }\n    await self.clients.openWindow(ROOT);\n  })());\n});\n")
console.log(`Offline-App-Shell erstellt (${files.length} Dateien).`)
