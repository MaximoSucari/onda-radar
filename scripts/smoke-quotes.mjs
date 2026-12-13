import { chromium } from 'playwright-core'
import { quoteService } from '../server/quotes.ts'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const origin = 'http://127.0.0.1:' + (process.env.PORT || 4173)
const current = JSON.parse(await readFile('data/ultimo-informe.json', 'utf8'))
const board = current.ideas.find((o) => o.en === 'Family Handoff Board')
const offers = JSON.parse(await readFile('data/supply/' + board.id + '.json', 'utf8'))
const tmp = await mkdtemp(join(tmpdir(), 'onda-smoke-'))
const actions = [],
  sent = [],
  errors = []
let smtp = true
const service = quoteService(tmp, {
  lookup: async () => board,
  supply: async () => ({ offers, running: false }),
  findContact: async () => undefined,
  mailStatus: () => ({ sender: 'demo@example.org', canRead: smtp, canSend: smtp }),
  sendMail: async (l) => {
    sent.push(l)
  },
  fetchReplies: async () => [],
})
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1340, height: 1100 }, serviceWorkers: 'block' })
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(4800)
await page.context().route('**/*', async (route) => {
  const req = route.request()
  const url = new URL(req.url())
  if (url.origin === origin) {
    const path = url.pathname
    if (req.method() === 'GET' && !path.startsWith('/api/')) return route.continue()
    if (path === '/api/research')
      return route.fulfill({ json: { current, history: [], stage: '', remaining: 50 } })
    if (path === '/api/supply/' + board.id) return route.fulfill({ json: { offers, running: false } })
    if (path === '/api/quotes/' + board.id) {
      assert.equal(req.headers()['x-onda-quotes'], '1')
      const cmd = req.method() === 'POST' ? req.postDataJSON() : undefined
      if (cmd) actions.push(cmd.action)
      try {
        return await route.fulfill({ json: await service(board.id, cmd) })
      } catch (e) {
        errors.push(e.message)
        return route.fulfill({ status: 409, json: { error: e.message } })
      }
    }
  }
  errors.push('Unexpected request ' + url.hostname + url.pathname)
  return route.abort()
})
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const field = (name) => page.getByLabel(name, { exact: true })
const quote = `Quantity: 100 packs\nPack size: 1 unit\nPrice per pack: USD 1.45\nMOQ: 50 packs\nSetup: waived\nFreight: USD 18\nTotal delivery: 10 business days\nValid until: 2099-12-31`
const capture = async (name) => {
  if (process.env.ONDA_CAPTURE === '1') await page.screenshot({ path: '.onda/' + name + '.png' })
}
const checkWidth = async () => {
  for (const width of [1120, 820, 540, 390, 320, 1340]) {
    await page.setViewportSize({ width, height: 1000 })
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'overflow ' + width,
    )
  }
}
const proposal = page.locator('.rfq-form textarea')
const dialog = page.getByRole('dialog')
const panel = page.locator('.rfq-main')
async function importQuote(body) {
  await click('Cargar respuesta')
  await proposal.fill(body)
  await click('Extraer condiciones')
  await field('Precio por pack').waitFor()
  assert.equal(await field('Packs cotizados').inputValue(), '100')
  assert.equal(await field('Preparación total').inputValue(), '0')
  await page.locator('.rfq-form select').last().selectOption('same')
  await click('Confirmar y comparar')
  await page.locator('.rfq-stats').waitFor()
}
try {
  await page.goto(origin + '/?suppliers=' + board.id)
  await click('Pedir y comparar cotizaciones')
  await panel.waitFor()
  assert.equal(await field('Destinatario').inputValue(), 'sales@4allpromos.com')
  assert.match(await proposal.inputValue(), /100 units/)
  await capture('rfq-form')
  await checkWidth()
  await click('Ver ejemplo')
  await page.locator('.rfq-stats').waitFor()
  await capture('rfq-demo')
  await click('Preparar contraoferta')
  assert.equal(await button('Revisar mensaje').isDisabled(), true)
  assert.equal(actions.length, 0)
  await click('Salir de la demo')
  await click('Revisar mensaje')
  await dialog.waitFor()
  await checkWidth()
  assert.equal(await button('Aprobar y enviar').isDisabled(), true)
  assert.deepEqual(actions, ['review'])
  await click('Volver a editar')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(sent.length, 0)
  const body = (await proposal.inputValue()) + '\n\nTest line.'
  await proposal.fill(body)
  await click('Revisar mensaje')
  await dialog.waitFor()
  assert.equal(await dialog.locator('pre').textContent(), body)
  await dialog.getByRole('checkbox').check()
  await click('Aprobar y enviar')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].body, body)
  await importQuote(quote)
  assert.match(await page.locator('.rfq-stats').innerText(), /USD 163/)
  await checkWidth()
  await click('Preparar contraoferta')
  assert.match(await proposal.inputValue(), /include shipping/)
  await click('Revisar mensaje')
  await dialog.waitFor()
  assert.match(await dialog.innerText(), /include shipping/)
  await click('Volver a editar')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(sent.length, 1)
  await page.locator('.rfq-list button').filter({ hasText: 'Identity' }).click()
  await importQuote(quote.replace('1.45', '1.25'))
  await page
    .locator('.rfq-list button')
    .first()
    .getByText(/Recomendada/)
    .waitFor()
  assert.match(await page.locator('.rfq-list button').first().innerText(), /Identity/)
  await click('Usar oferta en proyecto')
  await page.locator('.supply-project').waitFor()
  assert.match(await page.locator('.supply-project').innerText(), /Identity/)
  smtp = false
  await page.goto(origin + '/?suppliers=' + board.id + '&quotes=1')
  await page.locator('.rfq-list button').filter({ hasText: 'Gimmees' }).click()
  await click('Revisar mensaje')
  await dialog.waitFor()
  assert.equal(await button('Aprobar y abrir Gmail').isDisabled(), true)
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(sent.length, 1)
  assert.deepEqual(errors, [])
  console.log(
    'OK · 2 ofertas simuladas, aprobación individual, edición, negociación, comparación, proyecto, Gmail y móvil. Sin envíos ni conexiones externas.',
  )
} finally {
  await browser.close()
  await rm(tmp, { recursive: true, force: true })
}
