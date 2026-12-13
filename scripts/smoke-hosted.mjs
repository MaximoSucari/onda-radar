// Run against the static artifact with no Onda server or real accounts.
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const report = JSON.parse(await readFile('data/ultimo-informe.json', 'utf8'))
const build = await preview({
  build: { outDir: 'dist-web' },
  preview: { host: '127.0.0.1', port: 0 },
  appType: 'mpa',
})
const origin = 'http://127.0.0.1:' + build.httpServer.address().port
const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ viewport: { width: 1360, height: 768 }, serviceWorkers: 'block' })
const errors = []
await ctx.route('**/*', (route) => {
  const r = route.request()
  const url = new URL(r.url())
  if (url.origin === origin && r.method() === 'GET' && !url.pathname.startsWith('/api/'))
    return route.continue()
  errors.push([r.method(), url.pathname])
  return route.abort()
})
const p = await ctx.newPage()
p.on('pageerror', (e) => errors.push(e.message))
p.on('response', (r) => {
  if (!r.ok() && r.status() !== 304) errors.push([r.status(), new URL(r.url()).pathname])
})
p.setDefaultTimeout(6000)
const go = (q) => p.goto(origin + '/' + q)
const wait = (selector) => p.locator(selector).first().waitFor()
const click = (name) => p.getByRole('button', { name }).click()
const step = () => p.locator('.pf-bottom .primary').click()
const text = () => p.locator('body').innerText()
async function width() {
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
}
async function buy() {
  await wait('.sf-hero img')
  await p.locator('.sf-hero img').evaluate((img) => img.decode())
  await click(/Buy now/)
  await click(/Place test order/)
  await p.getByRole('link', { name: /Ver ventas y stock/ }).click()
  await wait('.pf-sales')
}
try {
  await go('?catalog=1')
  await p.getByText('10 ideas en 9 rubros').waitFor()
  const launch = p.locator('.desktop-detail').getByRole('link', { name: 'Simular lanzamiento' })
  assert.equal(await launch.getAttribute('href'), '/?pilot=' + report.ideas[0].id)
  assert.doesNotMatch(await text(), /Investigar de nuevo|Conectar Gmail/)
  await click(/^Simulador$/)
  await wait('.pf-s0')
  await step()
  await wait('.pf-s1')
  assert.match(await text(), /4AllPromos/)
  await step()
  await wait('.pf-s2')
  assert.doesNotMatch(await text(), /Vendure|Borrador verificado/)
  await step()
  await wait('.ugc-studio')
  await click(/^Problema$/)
  await click(/Guardar borrador local/)
  await click(/^Ver borrador$/)
  await wait('dialog')
  assert.match(await text(), /both adults think the other one has it/)
  assert.doesNotMatch(await text(), /Kora Creators|Conectar SideShift/)
  await p.keyboard.press('Escape')
  await step()
  await wait('.pf-s4')
  await click(/^Solo UGC$/)
  assert.match(await text(), /8 pedidos/)
  await click(/Ads.*USD 180/)
  assert.match(await text(), /38 pedidos/)
  await step()
  await buy()
  await p.getByRole('link', { name: /Probar clic UGC/ }).click()
  await buy()
  await p.reload()
  await wait('.pf-sales')
  assert.match(await text(), /98 \/ 100/)
  for (const source of ['ugc', 'paid_social'])
    assert.match(await p.locator('.dm-source[data-source=' + source + ']').innerText(), /USD 24/)
  const blank = await browser.newContext()
  const other = await blank.newPage()
  await other.goto(p.url())
  await other.getByText('No se pudo abrir esta demo').waitFor({ timeout: 6000 })
  await blank.close()
  await click('8 por día')
  await p.getByRole('link', { name: /Simular cotizaciones/ }).click()
  await wait('.rfq-stats')
  assert.doesNotMatch(await text(), /Conectar Gmail|Aprobar y enviar/)
  await click('Preparar contraoferta')
  await click('Revisar mensaje')
  const message = p.getByRole('dialog')
  assert.match(await message.innerText(), /vendor[12]@example\.org/)
  const simulate = message.getByRole('button', { name: 'Simular aprobación' })
  assert(await simulate.isDisabled())
  await message.getByRole('checkbox').check()
  await simulate.click()
  await p.getByText('Aprobación simulada. No se envió ningún mensaje.').waitFor()
  await p.setViewportSize({ width: 390, height: 844 })
  await go('?demo=completa&step=ugc')
  await wait('.ugc-studio')
  await width()
  for (const idea of report.ideas) {
    await go('?pilot=' + idea.id)
    for (const n of [0, 1, 2, 3, 4]) {
      await wait('.pf-s' + n)
      await width()
      await step()
    }
    await wait('.sf-hero img')
    await p.locator('.sf-hero img').evaluate((img) => img.decode())
    await width()
  }
  assert.deepEqual(errors, [])
  console.log(
    'OK · Radar, tienda, UGC y Ads, pedidos, stock, cotización simulada, aislamiento y diez ideas en móvil. Sin servidor de cuentas.',
  )
} catch (e) {
  console.error((await text()).slice(-480), errors.slice(0, 5))
  throw e
} finally {
  await browser.close()
  await build.close()
}
