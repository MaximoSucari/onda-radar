import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const origin = 'http://127.0.0.1:' + (process.env.PORT || 4173)

// A fresh development checkout may not have the bundled US report yet.
function fixture() {
  const createdAt = '2026-12-13T12:00:00Z'
  const sectors = [
    'Hogar',
    'Mascotas',
    'Cocina',
    'Viajes',
    'Deportes',
    'Tecnología',
    'Jardinería',
    'Movilidad',
    'Hobbies',
    'Belleza',
  ]
  const ideas = sectors.map((sector, i) => ({
    id: 'fixture-' + i,
    sector,
    title: 'Piloto local de ' + sector,
    kind: ['Producto', 'Servicio', 'Software'][i % 3],
    customer: 'Clientes de ' + sector,
    problem: 'Opciones escasas.',
    offer: 'Propuesta de prueba para ' + sector,
    rationale: 'Hipótesis del caso ' + i,
    pricing: 'Por unidad.',
    price: 49 + i,
    pilot: 'Medir cinco reservas de ' + sector,
    risk: 'Baja participación.',
    en: 'Local pilot ' + i,
    hook: 'Try a new option.',
    sourcing: 'Local pilot suppliers',
    evidence: [
      {
        id: 'source-' + i,
        source: 'Medio de prueba',
        channel: 'RSS',
        sector,
        title: 'Ejemplo de ' + sector,
        date: createdAt,
        url: 'https://example.org/news/' + i,
      },
    ],
  }))
  return {
    id: String(Date.parse(createdAt)),
    createdAt,
    ideas,
    signals: 10,
    candidates: 10,
    sources: [{ channel: 'RSS', name: 'Medio de prueba', state: 'ok', count: 10 }],
  }
}

const current = await readFile(new URL('../data/ultimo-informe.json', import.meta.url), 'utf8').then(
  JSON.parse,
  (err) => {
    if (err.code !== 'ENOENT') throw err
    return fixture()
  },
)
const { ideas } = current
assert.equal(ideas.length, 10)
assert.equal(new Set(ideas.map((o) => o.sector)).size, 10)
const state = {
  current,
  history: [{ id: current.id, createdAt: current.createdAt }],
  running: false,
  stage: '',
  configured: false,
  remaining: 50,
  shopify: false,
  sideShift: false,
}
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({
  viewport: { width: 1330, height: 920 },
  acceptDownloads: true,
  serviceWorkers: 'block',
})
page.setDefaultTimeout(8000)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))

// Never start a scan, contact integrations or load external links. Simulate the state read in memory.
await page.route('**/*', async (route) => {
  const req = route.request()
  const url = new URL(req.url())
  const supply = url.pathname.match(/^\/api\/supply\/([\w-]+)$/)
  if (url.origin === origin && supply && ['GET', 'POST'].includes(req.method())) {
    const file = new URL('../data/supply/' + supply[1] + '.json', import.meta.url)
    const offers = await readFile(file, 'utf8').then(JSON.parse, (err) => {
      if (err.code !== 'ENOENT') throw err
      return []
    })
    return route.fulfill({ json: { offers, running: false } })
  }
  if (req.method() === 'GET' && url.origin === origin) {
    if (url.pathname === '/api/shift/status') return route.fulfill({ json: { connected: false } })
    if (url.pathname === '/api/research') return route.fulfill({ json: state })
    if (!url.pathname.startsWith('/api/')) return route.continue()
  }
  errors.push(req.method() + ' ' + url.origin + url.pathname)
  return route.abort()
})

const rows = page.locator('.entry button.cols')
const detail = page.locator('.desktop-detail')
const dialog = page.getByRole('dialog')
const button = (root, name) => root.getByRole('button', { name, exact: typeof name === 'string' })
const nav = (name) => page.locator('nav button').filter({ hasText: name }).click()
const filter = (name) => page.locator('.switches button').filter({ hasText: name }).click()
async function checkWidth(label, container) {
  const diff = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(diff <= 1, label + ' desborda la pantalla en ' + diff + ' px')
  if (container) {
    const excess = await container.evaluate((el) => el.scrollWidth - el.clientWidth)
    assert.ok(excess <= 1, label + ' desborda el contenedor en ' + excess + ' px')
  }
}
async function checkDetail(root, idea) {
  assert.equal(await root.locator('.us-heading h2').innerText(), idea.title)
  await button(root, /^Evidencia/).click()
  const links = root.locator('.us-reference a')
  assert.ok(idea.evidence.length)
  assert.equal(await links.count(), idea.evidence.length)
  for (const [i, reference] of idea.evidence.entries()) {
    const link = links.nth(i)
    const href = new URL(await link.getAttribute('href'))
    assert.equal(href.protocol, 'https:')
    assert.equal(href.href, new URL(reference.url).href)
    assert.equal(await link.getAttribute('target'), '_blank')
    assert.match(await link.getAttribute('rel'), /noopener/)
  }
  await checkWidth('Evidencia', root)
  await button(root, 'Prueba').click()
  assert.ok((await root.innerText()).includes(idea.pilot))
  await checkWidth('Prueba', root)
  await button(root, 'Idea').click()
  await button(root, 'Crear proyecto').click()
}
async function checkProject(idea) {
  await page.locator('.workspace').waitFor()
  assert.equal(await page.locator('.project-head h1').innerText(), idea.title)
  assert.match(await page.locator('.project-head').innerText(), /USD/)
  const tabs = page.locator('.workspace .tabs button')
  const names =
    idea.kind === 'Producto'
      ? ['Costos', 'Proveedores', 'Campaña', 'Stock', 'Tienda']
      : ['Costos', 'Operación', 'Campaña', 'Oferta']
  assert.deepEqual(await tabs.allInnerTexts(), names)
  for (const [i, name] of names.entries()) {
    await tabs.nth(i).click()
    assert.equal(await tabs.nth(i).getAttribute('aria-pressed'), 'true')
    await checkWidth(name)
  }
  await tabs.first().click()
}
try {
  await page.goto(origin + '/')
  await rows.nth(9).waitFor()
  assert.equal(await rows.count(), 10)
  await checkWidth('Radar')
  const [first] = ideas
  const other = ideas.find((o) => (o.kind === 'Producto') !== (first.kind === 'Producto')) || ideas[1]
  const save = page.locator('.entry .save').first()
  await save.click()
  assert.equal(await save.getAttribute('aria-pressed'), 'true')
  await page.waitForFunction(
    (id) => JSON.parse(localStorage.getItem('onda-usa:saved') || '[]')[0]?.id === id,
    first.id,
  )
  await page.reload()
  await rows.nth(9).waitFor()
  await filter('Guardadas')
  assert.equal(await rows.count(), 1)
  assert.ok((await rows.first().innerText()).includes(first.title))
  await filter('Top 10')
  assert.equal(await rows.count(), 10)

  await button(page, /Ver fuentes/).click()
  await page.getByRole('dialog', { name: 'Fuentes del informe' }).waitFor()
  assert.match(await dialog.innerText(), /TikTok/)
  await dialog.locator('summary').filter({ hasText: 'RSS' }).click()
  await checkWidth('Fuentes', dialog)
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    button(page, 'Descargar informe').click(),
  ])
  assert.match(download.suggestedFilename(), /\.md$/i)
  const report = await readFile(await download.path(), 'utf8')
  assert.match(report, /^# Oportunidades de negocio en Estados Unidos/)
  assert.equal(report.match(/^## \d+\. /gm)?.length, 10)
  assert.ok((report.match(/\]\(https:\/\//g) || []).length >= 10)

  await rows.first().click()
  await checkDetail(detail, first)
  await checkProject(first)
  const price = page.getByLabel('Precio de prueba', { exact: true })
  await price.fill('73.25')
  await page.locator('.back').click()
  await page.waitForFunction(
    (id) =>
      JSON.parse(localStorage.getItem('onda-usa:projects') || '[]').some(
        (project) => project.idea.id === id && project.model.price === 73.25,
      ),
    first.id,
  )
  await page.reload()
  await nav('Proyectos')
  await page.getByRole('button').filter({ hasText: first.title }).first().click()
  assert.equal(await price.inputValue(), '73.25')
  await nav('Integraciones')
  await page.getByText(/Monid/).first().waitFor()
  await checkWidth('Integraciones')
  await nav('Radar')
  await page.setViewportSize({ width: 390, height: 844 })
  await filter('Top 10')
  await checkWidth('Radar móvil')
  await rows.nth(ideas.indexOf(other)).click()
  await dialog.waitFor()
  assert.equal(await dialog.evaluate((el) => el instanceof HTMLDialogElement && el.open), true)
  await checkDetail(dialog, other)
  await dialog.waitFor({ state: 'hidden' })
  await checkProject(other)
  await page.locator('.back').click()
  await checkWidth('Proyectos móvil')
  assert.deepEqual(errors, [])
  console.log(
    'OK · Radar de EE. UU., guardadas, fuentes, Markdown, borradores locales y móvil. Sin consultas externas.',
  )
} finally {
  await browser.close()
}
