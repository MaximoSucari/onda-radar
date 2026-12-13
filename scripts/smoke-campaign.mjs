// Isolated browser context. Intercept every API and forbid access to outside sites.
import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const root = 'http://127.0.0.1:' + (process.env.PORT || 4173)
const current = JSON.parse(await readFile('data/ultimo-informe.json', 'utf8'))
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const p = await browser.newPage({ viewport: { width: 1512, height: 772 }, serviceWorkers: 'block' })
p.setDefaultTimeout(5000)
const errors = []
let writes = 0,
  review
const userAction = (name) => p.getByRole('button', { name, exact: true })
p.on('pageerror', (e) => errors.push(e.message))
await p.route('**/*', async (route) => {
  const req = route.request(),
    url = new URL(req.url())
  if (url.origin === root) {
    if (!url.pathname.startsWith('/api/') && req.method() === 'GET') return route.continue()
    const item = url.pathname.match(/^\/api\/supply\/([\w-]+)\/idea$/)
    if (item && req.method() === 'GET')
      return route.fulfill({ json: current.ideas.find((i) => i.id === item[1]) })
    const supply = url.pathname.match(/^\/api\/supply\/([\w-]+)$/)
    if (supply && ['GET', 'POST'].includes(req.method())) {
      const file = new URL('../data/supply/' + supply[1] + '.json', import.meta.url)
      const offers = await readFile(file, 'utf8').then(JSON.parse, (err) => {
        if (err.code !== 'ENOENT') throw err
        return []
      })
      return route.fulfill({ json: { offers, running: false } })
    }
    if (url.pathname === '/api/research' && req.method() === 'GET')
      return route.fulfill({
        json: { current, running: false, stage: '', configured: true, remaining: 50, history: [current] },
      })
    if (url.pathname === '/api/shift/status')
      return route.fulfill({ json: { connected: true, writable: true, company: 'Kora Creators' } })
    if (url.pathname === '/api/shift/check') return route.fulfill({ json: {} })
    if (url.pathname === '/api/shift/preview') {
      review = req.postDataJSON()
      return route.fulfill({
        json: {
          ticket: 'mock',
          payload: { name: review.name, requirements: { contentGuidelines: review.brief }, status: 'draft' },
          company: 'Kora Creators',
        },
      })
    }
    if (url.pathname === '/api/shift/draft') {
      ++writes
      if (req.postDataJSON().ticket !== 'mock' || req.postDataJSON().confirm !== 'draft')
        errors.push('invalid confirmation')
      return route.fulfill({
        json: {
          name: review.name,
          id: 'test',
          verified: true,
          status: 'draft',
          briefVerified: true,
          company: 'Kora Creators',
        },
      })
    }
  }
  errors.push(req.method() + ' ' + url.pathname)
  return route.abort()
})
const width = async (label) => {
  let delta = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(delta <= 1, label + ' overflow ' + delta)
}
try {
  await p.goto(root + '/?demo=campana')
  await userAction('Crear tienda').waitFor()
  await userAction('Revisar borrador').waitFor()
  await p.evaluate(() => document.fonts.ready)
  assert.ok((await p.locator('.launch-title').innerText()).includes('Family Handoff Board'))
  for (const w of [1512, 1280, 1024, 940, 900, 768, 390, 320]) {
    await p.setViewportSize({ width: w, height: 772 })
    await width('launch ' + w)
    if (w >= 1024) {
      const box = await userAction('Revisar borrador').boundingBox()
      assert.ok(box.y + box.height < 772, 'CTA below fold at ' + w + 'px')
    }
    if (process.env.ONDA_CAPTURE && [1512, 390].includes(w))
      await p.screenshot({ path: '.onda/campaign-' + w + '.png', fullPage: true })
  }
  await p.setViewportSize({ width: 390, height: 844 })
  const hook = await p.locator('.story-cover strong').textContent()
  await userAction('Problema').click()
  assert.notEqual(hook, await p.locator('.story-cover strong').textContent())
  await userAction('Instagram').click()
  await p.locator('.budget button').last().click()
  await p.locator('.custom summary').click()
  await p.getByLabel('Duración').selectOption('15')
  await width('More')
  await userAction('Editar').click()
  await p.getByLabel('Frase de apertura').fill('Try this local draft')
  await userAction('Guardar guion').click()
  await p.reload()
  await p.getByText('Try this local draft').waitFor()
  await userAction('Revisar borrador').click()
  await p.getByRole('dialog').waitFor()
  assert.deepEqual(review.platforms, ['tiktok'])
  assert.match(review.brief, /One 15s vertical video/)
  assert.match(review.brief, /Try this local draft/)
  assert.ok(!JSON.stringify(review).includes('500'))
  await width('review')
  await userAction('Volver').click()
  assert.equal(writes, 0)
  await userAction('Revisar borrador').click()
  await userAction('Guardar borrador privado').click()
  await p.getByText('Borrador verificado en Kora Creators').waitFor()
  assert.equal(writes, 1)
  await userAction('Costos y operación').click()
  await p.locator('.workspace').waitFor()
  await userAction('Crear tienda').waitFor()
  assert.equal(await p.getByLabel('Producción de videos · total').inputValue(), '500')
  await userAction('Campaña').click()
  await userAction('Preparar campaña en SideShift').click()
  await p.getByLabel('Cambiar idea').selectOption(current.ideas[0].id)
  await userAction('Costos y operación').click()
  await p.locator('.workspace').waitFor()
  await userAction('Campaña').click()
  await userAction('Preparar campaña en SideShift').click()
  await userAction('Revisar borrador').waitFor()
  await p.locator('nav').getByText('Radar').click()
  for (const w of [320, 390, 768, 940, 1360]) {
    await p.setViewportSize({ width: w, height: 820 })
    await width('Radar ' + w)
  }
  await p.goto(root + '/?demo=completa&step=ugc')
  await p.locator('.ugc-studio').waitFor()
  await userAction('Problema').click()
  await userAction('Revisar borrador').click()
  const draft = p.getByRole('dialog')
  await draft.waitFor()
  assert.deepEqual(review.platforms, ['tiktok', 'instagram'])
  assert.match(review.brief, /both adults think the other one has it/)
  assert.match(await draft.innerText(), /Kora Creators/)
  assert.match(await draft.innerText(), /1 video por creador/)
  await userAction('Volver').click()
  assert.equal(writes, 1, 'preview should not create a second draft')
  assert.deepEqual(errors, [])
  console.log(
    'OK · Campaña, edición, persistencia, vista previa, autorización simulada y anchos de 320 a 1512 px. Sin contacto externo.',
  )
} finally {
  await browser.close()
}
