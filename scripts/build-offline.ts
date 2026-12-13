import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

const root = 'dist-web'
// Only static site files. Exclude maps, the worker itself, API paths and runtime data.
const allowed = [
  /^index\.html$/,
  /^(?:onda\.svg|(?:campanas|coleccion|estampas|market|relay|relay-life|rubros)\.png)$/,
  /^assets\/[A-Za-z0-9_.-]+\.(?:css|js|woff2|svg|png|webp|jpe?g|avif)$/,
  /^photos\/[a-z-]+\.webp$/,
  /^concepts\/[a-z0-9-]+\.svg$/,
  /^demo-assets\/[a-f0-9]{12}\/\d+\.png$/,
  /^products\/[a-z0-9-]+\/(?:index\.html|[A-Za-z0-9_-]+\.(?:svg|png|webp|jpe?g|avif|css|js))$/,
]
const files = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter((f) => f.isFile())
  .map((f) => relative(root, join(f.parentPath, f.name)).split(sep).join('/'))
  .filter((path) => allowed.some((re) => re.test(path)))
  .sort()
if (!files.includes('index.html') || !files.some((f) => f.endsWith('.js')))
  throw Error('Falta compilar Onda.')
const assets = []
for (const file of files) {
  const body = await readFile(join(root, file))
  assets.push({
    path: file === 'index.html' ? '/' : '/' + file,
    integrity: 'sha256-' + createHash('sha256').update(body).digest('base64'),
    bytes: body.length,
  })
}
const worker = String.raw`
const prefix = 'onda-offline-static-'
const name = prefix + version
const paths = new Set(assets.map((asset) => asset.path))
const total = assets.reduce((n, a) => n + a.bytes, 0)
// Only canonical public paths, with no cookies, referrers or URL parameters.
const options = {
  credentials: 'omit',
  redirect: 'error',
  referrerPolicy: 'no-referrer',
  cache: 'no-cache',
}
function message(state, done = 0) {
  return { type: 'onda-offline', state, version, percent: Math.floor((100 * done) / total) }
}
async function announce(state, done) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  for (const client of windows) client.postMessage(message(state, done))
}
async function install() {
  const cache = await caches.open(name)
  let next = 0,
    done = 0
  async function download() {
    while (next < assets.length) {
      const asset = assets[next++]
      // SRI prevents partial deployments from mixing files of different versions.
      const response = await fetch(asset.path, { ...options, integrity: asset.integrity })
      if (response.status !== 200) throw Error('Static file unavailable')
      await cache.put(asset.path, response)
      done += asset.bytes
      await announce('loading', done)
    }
  }
  try {
    await Promise.all(Array.from({ length: 4 }, download))
    await self.skipWaiting()
  } catch (error) {
    await caches.delete(name)
    await announce('failed')
    throw error
  }
}
self.addEventListener('install', (event) => event.waitUntil(install()))
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((key) => key.startsWith(prefix) && key !== name)
      await Promise.all(old.map((key) => caches.delete(key)))
      await self.clients.claim()
      await announce('ready', total)
    })(),
  ),
)
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'onda-offline-status') return
  event.waitUntil(
    (async () => {
      const entries = await (await caches.open(name)).keys()
      event.source?.postMessage(message(entries.length === assets.length ? 'ready' : 'failed', total))
    })(),
  )
})
async function respond(path, preferNetwork) {
  if (preferNetwork) {
    try {
      const response = await fetch(path, { ...options, signal: AbortSignal.timeout(1000) })
      if (response.ok) return response
    } catch {
      /* Recover the static shell when the server is unavailable. */
    }
  }
  return (await caches.match(path, { cacheName: name })) || fetch(path, options)
}
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.headers.has('authorization') || request.headers.has('range'))
    return
  const url = new URL(request.url)
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api') ||
    url.username ||
    url.password
  )
    return
  const navigation = request.mode === 'navigate'
  let path = url.pathname
  if (navigation) {
    if (path === '/index.html') path = '/'
    if (/^\/products\/[a-z0-9-]+\/?$/.test(path)) path = path.replace(/\/$/, '') + '/index.html'
    if (path !== '/' && !path.endsWith('/index.html')) return
  } else if (url.search || path === '/' || path.endsWith('.html')) return
  if (!paths.has(path)) return
  const demo = url.searchParams.get('show') === '1' || url.searchParams.get('demo') === 'completa'
  event.respondWith(respond(path, navigation && !demo))
})
`
const manifest = JSON.stringify(assets)
const version = createHash('sha256').update(manifest).update(worker).digest('hex').slice(0, 20)
await writeFile(
  join(root, 'onda-sw.js'),
  "const version = '" + version + "'\nconst assets = " + manifest + '\n' + worker,
)
console.log('Demo sin conexión · ' + assets.length + ' archivos · ' + version)
