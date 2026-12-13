// node scripts/smoke-images.mjs [dist-web|https://onda-radar.vercel.app]
// Only static GET requests. Each shop lives in a disposable browser context. No checkout or admin access.
import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import assert from 'node:assert/strict'
import sharp from 'sharp'

const target = process.argv[2] ?? 'dist-web'
const remote = /^https?:/.test(target)
const origin = remote ? new URL(target).origin : 'https://onda.localhost'
if (
  remote &&
  !/^https:\/\/[a-z0-9-]+\.vercel\.app$|^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin)
)
  throw Error('Usá un build local o una URL pública de Vercel')
const json = async (path) => JSON.parse(await readFile(path, 'utf8'))
const { cases } = await json('data/markets.json')
const current = (await json('data/ultimo-informe.json')).ideas
const archived = (await json('data/archivo-usa.json')).ideas
for (const group of [cases, current, archived]) assert.equal(group.length, 10)
const ids = [...new Set([...cases, ...current, ...archived].map((o) => o.id))]
const physical = new Set(
  [...cases, ...[...current, ...archived].filter((o) => o.kind === 'Producto')].map((o) => o.id),
)
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.html': 'text/html',
}
const csp = (await json('vercel.json')).headers
  .flatMap((h) => h.headers)
  .find((h) => h.key === 'Content-Security-Policy').value
const relay = '/products/the-handoff-board'
const files = new Map(),
  errors = new Set(),
  styles = new Set()
const failure = (where, e) => errors.add(where + ' · ' + e.message.split('\n')[0].slice(0, 125))
async function load(path) {
  const doc = path === '/' || path === relay
  const file = doc ? path + (path === '/' ? '' : '/') + 'index.html' : path
  const expected = types[extname(file)]
  assert(
    expected && !path.includes('..') && !path.startsWith('/api/'),
    'Solicitud ajena a los archivos de la demo',
  )
  let body,
    contentType = expected,
    policy = csp
  if (remote) {
    const r = await fetch(origin + path, {
      redirect: 'error',
      credentials: 'omit',
      signal: AbortSignal.timeout(12000),
    })
    assert(r.status === 200, 'HTTP ' + r.status)
    contentType = r.headers.get('content-type')?.split(';')[0]
    assert(
      contentType === expected ||
        (expected === 'text/javascript' && contentType === 'application/javascript'),
      'MIME inesperado ' + contentType,
    )
    policy = r.headers.get('content-security-policy')
    body = Buffer.from(await r.arrayBuffer())
  } else {
    const filepath = resolve(target, '.' + file)
    assert(filepath.startsWith(resolve(target) + sep))
    body = await readFile(filepath)
  }
  if (contentType.startsWith('image/')) {
    const meta = await sharp(body).metadata()
    assert(meta.width > 0 && meta.height > 0, 'Dimensiones inválidas')
    await sharp(body).resize(48).raw().toBuffer()
  }
  if (contentType === 'text/css') styles.add(path)
  return { body, contentType, headers: doc && policy ? { 'Content-Security-Policy': policy } : {} }
}
function asset(path) {
  if (!files.has(path))
    files.set(
      path,
      load(path).catch((e) => {
        failure(path, e)
        throw e
      }),
    )
  return files.get(path)
}
async function pool(list, job, n) {
  const queue = list.values()
  await Promise.all(
    Array.from({ length: n }, async () => {
      for (const item of queue)
        try {
          await job(item)
        } catch (e) {
          failure(item, e)
        }
    }),
  )
}
const products = ids.flatMap((id) => [0, 1].map((i) => '/demo-assets/' + id + '/' + i + '.png'))
const paths = [
  ...products,
  ...cases.map((c) => '/photos/' + c.slug + '.webp'),
  '/photos/fan-bag-detail.webp',
  ...cases.map((c) => '/concepts/' + c.slug + '.svg'),
  '/relay.png',
  '/relay-life.png',
  '/market.png',
  '/rubros.png',
  '/campanas.png',
  '/coleccion.png',
  '/estampas.png',
  '/onda.svg',
]
await pool(paths, asset, 6)
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1380, height: 900 }, serviceWorkers: 'block' })
await ctx.route('**/*', async (route) => {
  const req = route.request(),
    u = new URL(req.url())
  try {
    if (req.method() === 'POST' && u.origin === origin) {
      if (u.pathname === '/api/merchant' && req.postDataJSON()?.action === 'live')
        return route.fulfill({ json: { login: true } })
      if (u.pathname === '/api/creator' && req.postDataJSON()?.action === 'status')
        return route.fulfill({ json: { connected: false } })
    }
    assert(req.method() === 'GET' && u.origin === origin, 'Solo GET estático del mismo origen')
    await route.fulfill(await asset(u.pathname))
  } catch (e) {
    if (!e.message.includes('closed')) failure(u.pathname, e)
    await route.abort().catch(() => {})
  }
})
async function view() {
  const p = await ctx.newPage()
  p.setDefaultTimeout(3200)
  p.on('pageerror', (e) => failure(new URL(p.url()).pathname, e))
  p.on('console', (m) => {
    if (m.type() === 'error' && /Content Security Policy/i.test(m.text()))
      errors.add(
        'CSP bloqueó ' + (m.text().match(/(?:font|img|style|script|default)-src/)?.[0] ?? 'un recurso'),
      )
  })
  return p
}
// Include CSS sprites and data URLs, and verify a visible image occupies its intended area.
async function check(p, selector) {
  const element = p.locator(selector).first()
  await element.waitFor()
  const images = await element.evaluate(async (el) => {
    const media = new Set()
    for (const node of [el, ...el.querySelectorAll('*')]) {
      if (!node.clientWidth || !node.clientHeight) continue
      if (node instanceof HTMLImageElement) {
        await node.decode()
        if (!node.naturalWidth) throw Error('Imagen sin ancho')
        media.add(node.currentSrc)
      }
      for (const pseudo of [null, '::before', '::after']) {
        for (const [, url] of getComputedStyle(node, pseudo).backgroundImage.matchAll(/url\("([^"]+)"\)/g)) {
          if (media.has(url)) continue
          const img = new Image()
          img.src = url
          await img.decode()
          media.add(url)
        }
      }
    }
    return media.size
  })
  assert(images > 0, 'Sin imagen visible en ' + selector)
}
async function go(p, path) {
  await p.goto(origin + path, { waitUntil: 'domcontentloaded', timeout: 15000 })
}
let stores = 0,
  campaigns = 0,
  listings = 0
try {
  const page = await view()
  await go(page, '/')
  await check(page, '.mk-list')
  assert.equal(await page.locator('.mk-row img').count(), cases.length)
  await go(page, '/?catalog=1')
  await check(page, '.entry')
  await go(page, relay)
  await check(page, '.photos')
  await page.locator('.thumbnail').last().click()
  await check(page, '.photos img:visible')
  await page.close()
  await pool(
    ids,
    async (id) => {
      const p = await view()
      try {
        for (const [route, selector] of [
          ['sell', '.mk-preview'],
          ['campaign', '.story-grid .portrait'],
        ]) {
          try {
            if (route === 'sell' && !physical.has(id)) continue
            await go(p, '/?' + route + '=' + id)
            await check(p, selector)
            if (route === 'sell') listings++
            else campaigns++
          } catch (e) {
            failure(route + '/' + id, e)
          }
        }
        await go(p, '/?pilot=' + id)
        for (const selector of [
          '.pf-s0 .pf-feature',
          null,
          '.pf-preview-img',
          '.ugc-studio .portrait',
          '.pf-video',
        ]) {
          if (selector) await check(p, selector)
          else await p.locator('.pf-s1').waitFor()
          await p.locator('.pf-bottom .primary').click()
        }
        await check(p, '.sf-hero')
        const image = p.locator('.sf-hero img')
        const listing = cases.find((c) => c.id === id)
        const first = await image.getAttribute('src')
        if (listing) assert.equal(first, '/photos/' + listing.slug + '.webp')
        else assert.equal(first, '/demo-assets/' + id + '/0.png')
        await p.locator('.sf-thumbs button').nth(1).click()
        await check(p, '.sf-hero')
        const second = await image.getAttribute('src')
        assert.notEqual(first, second)
        if (listing?.slug === 'fan-bag') assert.equal(second, '/photos/fan-bag-detail.webp')
        else assert.equal(second, '/demo-assets/' + id + '/1.png')
        stores++
      } finally {
        await p.close()
      }
    },
    3,
  )
  for (const file of styles) {
    const { body } = await asset(file)
    for (const [, url] of body.toString().matchAll(/url\(["']?([^)"']+\.(?:webp|png|jpg|svg))["']?\)/gi)) {
      const x = new URL(url, origin + file)
      assert.equal(x.origin, origin)
      await asset(x.pathname).catch(() => {})
    }
  }
} catch (e) {
  failure('radar o Relay', e)
} finally {
  await browser.close()
}
console.log(
  `${target} · ${paths.length} imágenes de catálogo revisadas · ${listings}/${physical.size} fichas · ${campaigns}/${ids.length} campañas · ${stores}/${ids.length} tiendas con UGC y galería · ${styles.size} CSS`,
)
if (errors.size) {
  console.error([...errors].join('\n'))
  process.exitCode = 1
}
