import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import feed from '../data/markets.json' with { type: 'json' }
const build = await preview({
  build: { outDir: 'dist-web' },
  preview: { host: '127.0.0.1', port: 0 },
  appType: 'mpa',
})
const origin = 'http://127.0.0.1:' + build.httpServer.address().port
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block' })
  const p = await ctx.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(4000)
  await p.route('**/*', (r) => {
    const req = r.request(),
      u = new URL(req.url())
    if (u.origin === origin && req.method() === 'GET' && !u.pathname.startsWith('/api/')) return r.continue()
    if (u.origin === origin && u.pathname === '/api/market-checks')
      return r.fulfill({
        json: Object.fromEntries(
          feed.cases.map((x, i) => [
            x.url,
            { status: i === 0 ? 'changed' : 'ok', checkedAt: feed.checkedAt },
          ]),
        ),
      })
    if (u.origin === origin && u.pathname === '/api/merchant' && req.postDataJSON().action === 'live')
      return r.fulfill({ json: { login: true } })
    errors.push(u.pathname)
    return r.abort()
  })
  const rows = p.locator('button.mk-row')
  for (const width of [1380, 1024, 910, 768, 390, 320]) {
    await p.setViewportSize({ width, height: 910 })
    await p.goto(origin)
    await p.evaluate(() => sessionStorage.clear())
    await p.reload()
    await rows.first().waitFor()
    assert.equal(await rows.count(), 10)
    await p.locator('.mk-row img').evaluateAll((els) => Promise.all(els.map((e) => e.decode())))
    const fits = async () =>
      assert(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        'Overflow at ' + width,
      )
    await fits()
    if (process.env.ONDA_UI_CHECK && [1380, 390].includes(width))
      await p.screenshot({ path: '.onda/home-' + width + '.png' })
    await rows.first().click()
    await p.getByRole('button', { name: 'Ver evidencia' }).click()
    await p
      .getByRole('dialog')
      .getByText(/447 apoyos de TWD/)
      .waitFor()
    await p.keyboard.press('Escape')
    await p.getByRole('link', { name: 'Preparar producto' }).click()
    await p.getByText('Concert Bag & Photo Insert', { exact: true }).first().waitFor()
    const link = p.getByRole('link', { name: 'Ingresar con Shopify' })
    await link.waitFor()
    assert.equal(await link.getAttribute('href'), '/api/merchant?login=2b2c18e1b4da')
    await fits()
    await p.goto(origin)
    await p.getByRole('button', { name: 'Revisar fuentes' }).click()
    await p.getByText('Top 9', { exact: true }).waitFor()
    assert.equal(await rows.count(), 9)
    await p.reload()
    await p.getByText('Top 9', { exact: true }).waitFor()
  }
  assert.deepEqual(errors, [])
  console.log('OK · diez casos, descarte al cambiar el precio, fuentes, Shopify y seis anchos.')
} finally {
  await browser.close()
  await build.close()
}
