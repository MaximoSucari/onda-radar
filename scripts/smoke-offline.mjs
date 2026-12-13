// Run against a local production artifact. No account, live API or external browser profile.
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const production = process.argv[2] === '--production'
const outDir = production ? 'dist-web' : process.argv[2] || 'dist-web'
const config = JSON.parse(await readFile('vercel.json', 'utf8'))
const csp = config.headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy').value
const worker = production
  ? await (await fetch('https://onda-radar.vercel.app/onda-sw.js')).text()
  : await readFile(join(outDir, 'onda-sw.js'), 'utf8')
const manifest = JSON.parse(worker.split('\n')[1].replace('const assets = ', ''))
const build = await preview({
  build: { outDir },
  preview: { host: '127.0.0.1', port: 0, headers: { 'Content-Security-Policy': csp } },
  appType: 'mpa',
})
const origin = production
  ? 'https://onda-radar.vercel.app'
  : 'http://127.0.0.1:' + build.httpServer.address().port
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--disable-background-networking'],
})
const ctx = await browser.newContext({ viewport: { width: 1360, height: 800 } })
const errors = []
await ctx.route('**/*', (route) => {
  const req = route.request()
  const url = new URL(req.url())
  if (url.origin === origin && req.method() === 'GET' && !url.pathname.startsWith('/api'))
    return route.continue()
  errors.push(req.method() + ' ' + url.pathname)
  return route.abort()
})
const page = await ctx.newPage()
page.setDefaultTimeout(10000)
page.on('pageerror', (e) => errors.push(e.message))
page.on('response', (res) => {
  if (!res.ok() && res.status() !== 304) errors.push(res.status() + ' ' + new URL(res.url()).pathname)
})
const ready = () => page.getByText('Lista sin conexión', { exact: true }).waitFor({ timeout: 30000 })
const wait = (selector) => page.locator(selector).first().waitFor()
const button = (name) => page.getByRole('button', { name }).click()
const text = () => page.locator('body').innerText()
try {
  await page.goto(origin + '/?show=1')
  await ready()
  const cached = await page.evaluate(async () => {
    const names = (await caches.keys()).filter((n) => n.startsWith('onda-offline-static-'))
    if (names.length !== 1) throw Error('Expected one versioned static cache')
    const keys = await (await caches.open(names[0])).keys()
    return keys.map((r) => r.url).sort()
  })
  assert.deepEqual(cached, manifest.map((asset) => origin + asset.path).sort())
  assert(!cached.some((url) => url.includes('/api') || url.includes('?')))
  await ctx.setOffline(true)
  assert.equal((await page.reload()).fromServiceWorker(), true)
  await ready()
  const link = page.locator('article.mk-card').getByRole('link', { name: 'Iniciar demo' })
  const selected = new URL(await link.getAttribute('href'), origin).searchParams.get('pilot')
  assert.match(selected, /^[a-f0-9]{12}$/)
  await link.click()
  for (const step of [0, 1, 2, 3, 4]) {
    await wait('.pf-s' + step)
    assert.equal(new URL(page.url()).searchParams.get('pilot'), selected)
    if (step === 2) assert.match(await text(), /Shopify/)
    if (step === 3) await wait('.ugc-studio')
    if (step === 4) assert.match(await text(), /Ads/)
    await page.locator('.pf-bottom .primary').click()
  }
  await wait('.sf-hero img')
  await page
    .locator('.sf-hero img')
    .first()
    .evaluate((img) => img.decode())
  assert.equal(new URL(page.url()).searchParams.get('utm_campaign'), selected)
  await button(/Buy now/)
  await button(/Place test order/)
  await page.getByRole('link', { name: /Ver ventas y stock/ }).click()
  await wait('.pf-sales')
  assert.equal((await page.reload()).fromServiceWorker(), true)
  await wait('.pf-sales')
  assert.equal(await page.locator('.pf-sales .pf-numbers strong').first().innerText(), '1')
  assert.match(await page.locator('.dm-source[data-source=paid_social]').innerText(), /USD/)
  assert.equal((await page.goto(origin + '/?catalog=1')).fromServiceWorker(), true)
  await wait('.usa .entry')
  assert.equal((await page.goto(origin + '/products/the-handoff-board')).fromServiceWorker(), true)
  await page.getByText('The Handoff Board', { exact: true }).first().waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'OK · ' +
      cached.length +
      ' archivos públicos. Sin red desde el ranking hasta la compra y las ventas. Sin solicitudes a cuentas ni API.',
  )
} catch (error) {
  console.error(page.url(), (await text()).slice(-510), errors.slice(0, 5))
  throw error
} finally {
  await browser.close()
  await build.close()
}
