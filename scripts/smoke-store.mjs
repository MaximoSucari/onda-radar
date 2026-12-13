// Live local API and SQLite, isolated from user stores, messages, credentials and accounts.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, symlink, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { createServer } from 'node:net'
import { once } from 'node:events'

const temp = await mkdtemp(join(tmpdir(), 'onda-store-test-'))
for (const folder of ['dist', 'data', 'public']) await symlink(resolve(folder), join(temp, folder), 'dir')
const report = JSON.parse(await readFile('data/ultimo-informe.json', 'utf8'))
const probe = createServer().listen(0, '127.0.0.1')
await once(probe, 'listening')
const port = probe.address().port
const origin = 'http://127.0.0.1:' + port
await new Promise((r) => probe.close(r))
const api = spawn(process.execPath, [resolve('server/main.ts')], {
  cwd: temp,
  env: { PORT: String(port) },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
const errors = []
try {
  await Promise.race([
    once(api.stdout, 'data'),
    once(api, 'exit').then(() => {
      throw Error('El servidor de prueba no arrancó')
    }),
  ])
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 768 }, serviceWorkers: 'block' })
  await ctx.route('**/*', (route) => {
    const req = route.request(),
      url = new URL(req.url())
    const path = url.pathname
    if (url.origin === origin) {
      if (
        req.method() === 'GET' &&
        (!path.startsWith('/api/') ||
          /^\/api\/(research|pilots\/[\da-f-]+(\/images\/\d+)?|(?:shift\/proof|store-proof)\/[a-f0-9]{12}|supply\/[\da-f]{12}(\/idea)?|shopify-draft)$/.test(
            path,
          ))
      )
        return route.continue()
      if (req.method() === 'POST' && /^\/api\/pilots(\/[\da-f-]+\/(orders|campaign))?$/.test(path))
        return route.continue()
      if (path === '/api/shift/status') return route.fulfill({ json: { connected: false } })
    }
    errors.push(req.method() + ' ' + path)
    return route.abort()
  })
  const p = await ctx.newPage()
  p.setDefaultTimeout(10000)
  p.on('pageerror', (e) => errors.push(e.message))
  const btn = (name) => p.getByRole('button', { name })
  const click = (name) => btn(name).click()
  const link = (name) => p.getByRole('link', { name }).click()
  const wait = (sel) => p.locator(sel).first().waitFor()
  const body = () => p.locator('body').innerText()
  const step = () => p.locator('.pf-bottom .primary').click()
  const selected = async (scope, ...names) => {
    for (const name of names) {
      const button = scope.getByRole('button', { name, exact: true })
      assert.equal(await button.getAttribute('aria-pressed'), 'true', 'Selección de campaña: ' + name)
    }
  }
  const widths = async (name, selector) => {
    await p.evaluate(() => document.fonts.ready)
    for (const width of [320, 390, 800, 1360]) {
      await p.setViewportSize({ width, height: 768 })
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      assert(overflow <= 1, name + ' horizontal overflow at ' + width + ': ' + overflow)
      if (selector && width === 1360) {
        const bottom = await p.locator(selector).evaluate((e) => e.getBoundingClientRect().bottom)
        assert(bottom <= 768, name + ' CTA below fold ' + bottom)
      }
    }
  }
  try {
    await p.goto(origin + '/?catalog=1')
    await click(/^Simulador$/)
    await wait('.pf-s0')
    assert.match(await body(), /The Handoff Board/)
    await widths('señales', '.pf-bottom .primary')
    await step()
    await widths('proveedor', '.pf-bottom .primary')
    // Choose the reference offer explicitly. Reachability can change the default order.
    await click(/4AllPromos/)
    assert.match(await body(), /USD 680/)
    await click(/Simular negociación/)
    assert.match(await body(), /USD 705/)
    await click(/Quitar simulación/)
    await step()
    await widths('editor', '.pf-bottom .primary')
    await p.getByLabel('Precio en USD').fill('0')
    assert(await btn('Crear tienda privada en Vendure').isDisabled())
    await p.getByLabel('Precio en USD').fill('24')
    await click(/Exportar a Shopify/)
    await p.getByText(/Sin tienda conectada/).waitFor()
    await widths('exportación')
    const download = p.waitForEvent('download')
    await click('Descargar CSV')
    const file = await download
    const csv = await readFile(await file.path(), 'utf8')
    assert.match(csv, /"false","draft","ONDA-8BAD003C3674"/)
    assert.match(csv, /"24.00"/)
    await p.keyboard.press('Escape')
    await step()
    const studio = p.locator('.pf-s3 .launch')
    await studio.waitFor()
    await widths('creación de campaña', '.pf-bottom .primary')
    await selected(studio, 'TikTok', 'Instagram', 'Demostración')
    await click(/^Problema$/)
    await click(/USD 500.*5 creadores/)
    await selected(studio, 'Problema')
    assert.match(await studio.locator('.production').innerText(), /5 videos/)
    await click(/^Ver brief$/)
    const brief = p.getByRole('dialog')
    const copy = await brief.innerText()
    assert.match(copy, /TikTok \/ Instagram/)
    assert.match(copy, /both adults think the other one has it/)
    await brief.getByRole('button', { name: 'Volver', exact: true }).click()
    await brief.waitFor({ state: 'hidden' })
    await studio.locator('.custom summary').click()
    await click(/Restaurar plan sugerido/)
    await selected(studio, 'TikTok', 'Instagram', 'Demostración')
    assert.match(await studio.locator('.production').innerText(), /2 videos/)
    await step()
    await wait('.pf-s4')
    await click(/Vendure · Tienda privada/)
    await wait('.receipt-card')
    assert.match(await body(), /100 de 100 unidades/)
    await p.keyboard.press('Escape')
    await widths('simulación de demanda', '.pf-bottom .primary')
    await click(/Solo UGC/)
    assert.match(await p.locator('.dm-path').innerText(), /8 pedidos/)
    await click(/Ads.*USD 180/)
    assert.match(await p.locator('.dm-path').innerText(), /38 pedidos/)
    await click(/^Instagram$/)
    await p.locator('.pf-scenes summary').click()
    await click(/^Problema$/)
    const ready = p.waitForEvent('popup')
    await link(/Abrir el editor de SideShift/)
    const editor = await ready
    editor.setDefaultTimeout(5000)
    await editor.locator('.launch').waitFor()
    await selected(editor, 'TikTok', 'Instagram', 'Problema')
    await editor.getByRole('button', { name: 'Comparación', exact: true }).click()
    await p.locator('.pf-tabs button[aria-pressed="true"]').filter({ hasText: 'Comparación' }).waitFor()
    await editor.close()
    await selected(p.locator('.pf-s4'), 'Instagram')
    await click(/^Shop Relay$/)
    await wait('.sf-body')
    assert.match(p.url(), /utm_source=instagram&utm_campaign=8bad003c3674/)
    await widths('tienda', '.sf-actions .sf-buy')
    const store = p.url().split('&')[0]
    await click('See it in use')
    assert.match(await p.locator('.sf-hero img').getAttribute('src'), /^\/api\/pilots\/[\da-f-]+\/images\/1$/)
    await p.locator('.sf-hero img').evaluate((x) => x.decode())
    assert.match(p.url(), /utm_medium=paid_social/)
    await click('Increase quantity')
    await click(/Buy now/)
    await widths('checkout', '.sf-buy')
    assert.match(await body(), /\$48.00/)
    await click(/Place test order/)
    await wait('.sf-success')
    await widths('confirmación', '.sf-buy')
    await link(/Ver ventas y stock/)
    await wait('.pf-sales')
    const results = p.url()
    await widths('ventas')
    assert.match(await body(), /98 \/ 100/)
    assert.match(await body(), /Instagram · USD 48/)
    assert.match(await p.locator('.dm-source[data-source=paid_social]').innerText(), /USD 48/)
    await p.goto(store)
    await click(/Buy now/)
    await click(/Place test order/)
    await wait('.sf-success')
    await p.goto(results)
    await wait('.pf-sales')
    const text = await body()
    for (const expected of ['97 / 100', 'Directo', 'Instagram · USD 48', 'USD 72', '#1002'])
      assert(text.includes(expected), expected)
    await link('Probar clic UGC')
    await click(/Buy now/)
    await click(/Place test order/)
    await wait('.sf-success')
    await link(/Ver ventas y/)
    await wait('.pf-sales')
    assert.match(await p.locator('.dm-source[data-source=ugc]').innerText(), /USD 24/)
    assert.match(await body(), /96 \/ 100/)
    await click('8 por día')
    await link('Simular cotizaciones de reposición')
    await wait('.rfq-stats')
    assert.match(await body(), /Reposición sugerida · 100 unidades/)
    assert.match(await body(), /Datos simulados/)
    for (const idea of report.ideas) {
      await p.setViewportSize({ width: 390, height: 844 })
      await p.goto(origin + '/?pilot=' + idea.id)
      await wait('.pf-s0')
      await step()
      await step()
      await step()
      await wait('.pf-s3 .launch')
      await step()
      await wait('.pf-s4')
      await step()
      await wait('.sf-body')
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390, idea.title)
      await click(/Buy now/)
      await click(/Place test order/)
      await wait('.sf-success')
      await link(/Ver ventas y/)
      await wait('.pf-sales')
      assert.match(await body(), /#1001/)
      assert.equal(await p.locator('.pf-callout').count(), idea.kind === 'Producto' ? 1 : 0)
    }
    await link('Mis tiendas')
    await wait('.pf-shops')
    assert.equal(await p.locator('.pf-shops>div').count(), report.ideas.length + 1)
    await widths('mis tiendas')
    assert.deepEqual(errors, [])
    console.log(
      'OK · ' +
        report.ideas.length +
        ' ideas, negociación, CSV, brief de campaña, anuncio, compra y venta directa, caja, reposición y ancho de 320 a 1360 px. SQLite temporal, sin tráfico externo.',
    )
  } catch (e) {
    console.error(p.url(), (await body()).slice(-650), errors)
    throw e
  }
} finally {
  await browser?.close()
  if (api.exitCode === null) {
    api.kill()
    await once(api, 'exit')
  }
  await rm(temp, { recursive: true, force: true })
}
