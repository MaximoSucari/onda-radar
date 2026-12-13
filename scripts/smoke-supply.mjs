import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const origin = 'http://127.0.0.1:' + (process.env.PORT || 4173)
const load = async (name) =>
  JSON.parse(await readFile(new URL('../data/' + name + '.json', import.meta.url), 'utf8'))
const current = await load('ultimo-informe')
const board = current.ideas.find((o) => o.en === 'Family Handoff Board')
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({
  viewport: { width: 1330, height: 920 },
  acceptDownloads: true,
  serviceWorkers: 'block',
})
const errors = [],
  searches = []
page.setDefaultTimeout(8500)
page.on('pageerror', (err) => errors.push(err.message))
let polls = 0
await page.route('**/*', async (route) => {
  const req = route.request(),
    url = new URL(req.url())
  if (url.origin === origin) {
    const path = url.pathname
    if (req.method() === 'GET' && !path.startsWith('/api/')) return route.continue()
    if (req.method() === 'GET' && path === '/api/research')
      return route.fulfill({ json: { current, history: [], stage: '', remaining: 50 } })
    if (path === '/api/shift/status') return route.fulfill({ json: { connected: false } })
    const id = path.match(/^\/api\/supply\/([a-f0-9]{12})(\/samples)?$/)
    if (id) {
      const post = req.method() === 'POST'
      if (post) assert.equal(req.headers()['x-onda-supply'], '1')
      if (id[2] && post)
        return route.fulfill({
          json: {
            query: 'board',
            items: [
              {
                title: 'Erasable board',
                url: 'https://example.org/board?shclid=keep',
                seller: 'Shop',
                price: 15,
              },
            ],
          },
        })
      if (post) searches.push(id[1] + url.search)
      if (!post && id[1] === board.id) polls++
      const offers = await load('supply/' + id[1])
      return route.fulfill({ json: { offers, running: post && searches.length === 1 } })
    }
  }
  errors.push(req.method() + ' ' + url.pathname)
  return route.abort()
})
const btn = (name) => page.getByRole('button', { name, exact: true })
const focus = page.locator('.supply-focus')
const supplier = (name) => page.locator('.supply-row button').filter({ hasText: name })
async function width() {
  const delta = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(delta <= 1, 'Overflow ' + delta + 'px at ' + page.viewportSize().width)
}
try {
  await page.goto(origin + '/?catalog=1')
  await page.locator('.entry button.cols').filter({ hasText: board.title }).click()
  await page.locator('.desktop-detail .supply-summary').click()
  await focus.waitFor()
  await btn('Actualizar precios').waitFor()
  assert.ok(polls > 0)
  assert.deepEqual(searches, [board.id])
  assert.equal(await page.locator('.supply-row').count(), 6)
  assert.match(await focus.innerText(), /USD 680/)
  assert.match(await focus.innerText(), /28,3 %/)
  await supplier('Faire').click()
  assert.match(await page.locator('.supply-grid').innerText(), /Sin tarifa pública/)
  assert.match(await supplier('Faire').innerText(), /USD 150/)
  await supplier('4AllPromos').click()
  await btn('25').click()
  assert.match(await page.locator('.supply-math').innerText(), /136,5/)
  await btn('Restablecer').click()
  await btn('250').click()
  assert.match(await focus.innerText(), /Identity[- ]Links/)
  assert.match(await page.locator('.supply-offer').innerText(), /300 × USD 0,98/)
  await page.locator('.supply-inputs summary').click()
  await btn('Restablecer').click()
  await page.getByLabel('Flete de entrada sin cotizar').fill('50')
  assert.match(await focus.innerText(), /USD 655/)
  await page.getByLabel('Precio de venta', { exact: true }).fill('22.50')
  assert.doesNotMatch(await focus.innerText(), /USD 655/)
  await btn('Restablecer').click()
  await btn('Buscar en Shopify').click()
  const url = await page.locator('.sample-list li a').getAttribute('href')
  assert.equal(url, 'https://example.org/board?shclid=keep')
  const [file] = await Promise.all([page.waitForEvent('download'), btn('Descargar').click()])
  const md = await readFile(await file.path(), 'utf8')
  assert.match(md, /USD 680/)
  assert.match(md, /4allpromos.com/)
  assert.doesNotMatch(md, /shclid/)
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('?refresh=1')),
    btn('Actualizar precios').click(),
  ])
  assert.equal(searches.at(-1), board.id + '?refresh=1')
  for (const w of [1440, 1120, 920, 768, 390, 320]) {
    await page.setViewportSize({ width: w, height: 850 })
    await width()
  }
  await btn('Crear proyecto con estos costos').click()
  await page.locator('.supply-project').waitFor()
  assert.match(await page.locator('.supply-project').innerText(), /4AllPromos/)
  await width()
  await btn('Comparar proveedores').click()
  await focus.waitFor()
  await btn('Volver').click()
  await page.locator('.supply-project').waitFor()
  for (const o of current.ideas) {
    await page.goto(origin + '/?suppliers=' + o.id)
    await focus.waitFor()
    assert.ok((await page.locator('.supply-row').count()) >= 2)
    assert.equal(await page.locator('.sample-list').count(), o.kind === 'Producto' ? 1 : 0)
    await width()
  }
  assert.deepEqual(errors, [])
  console.log(
    'OK · 10 ideas, búsqueda, sondeo, mayoristas, muestras, lotes, simulaciones, exportación, proyecto y móvil. Sin red externa.',
  )
} finally {
  await browser.close()
}
