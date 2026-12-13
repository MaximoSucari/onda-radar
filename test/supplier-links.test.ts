import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { supplyService } from '../server/supply.ts'
import {
  availableOffers,
  checkSupplierLinks,
  mergeLinks,
  publicAddress,
  type SupplierLinks,
} from '../server/supplier-links.ts'
import type { Vendor } from '../src/supply.ts'
import type { Opportunity } from '../src/research.ts'

const url = 'https://example.org/listing'
const faq = 'https://example.org/faq'
const card = { url, sources: [faq] }
const ok = { code: 200, text: '<title>Labels</title><p>Out of stock</p>' }

test('GET distingue bajas, bloqueos y fallos temporales. Nunca descarta por falta de stock.', async () => {
  for (const [page, status] of [
    [{ code: 404 }, 'gone'],
    [{ code: 410 }, 'gone'],
    [{ code: 403 }, 'blocked'],
    [{ code: 429 }, 'blocked'],
    [{ code: 502 }, 'unknown'],
    [{ code: 200, text: '<title>Just a moment...</title>' }, 'blocked'],
    [{ code: 200, text: '<h1>Product no longer available</h1>' }, 'gone'],
    [{ code: 200, text: '<title>Error 404 | Catalog</title>' }, 'gone'],
    [{ code: 200, text: '<h1>404 Not Found</h1>' }, 'gone'],
    [{ code: 200, text: '<p>This listing has been removed</p>' }, 'gone'],
    [{ code: 200, text: '<script>Product not found</script><h1>Box 404</h1>' }, 'ok'],
    [ok, 'ok'],
  ] as const) {
    const result = await checkSupplierLinks([card], async () => page)
    assert.equal(result[url].status, status, JSON.stringify(page))
    assert.ok(Date.parse(result[url].checkedAt))
    assert.equal(result[url].code, page.code)
  }
  const timeout = await checkSupplierLinks([card], async () => {
    throw Error('timeout')
  })
  assert.equal(timeout[url].status, 'unknown')
  const gone = await checkSupplierLinks([card], async () => ({ code: 410 }))
  assert.deepEqual(mergeLinks(gone, timeout), gone)
})

test('Descarta redirecciones al inicio y conserva fichas mudadas y fuentes bloqueadas', async () => {
  const links = await checkSupplierLinks([card], async (u) =>
    u.href === url
      ? { code: 301, location: '/en-us/?from=old' }
      : u.href === faq
        ? { code: 302, location: '/new' }
        : ok,
  )
  assert.equal(links[url].status, 'gone')
  assert.equal(links[faq].status, 'ok')
  const vendor = card as Vendor
  assert.deepEqual(availableOffers([vendor], links), [])
  assert.deepEqual(availableOffers([{ ...vendor, url: faq, sources: [url] }], links), [
    { url: faq, sources: [] },
  ])
})

test('Solo consulta fichas HTTPS del catálogo una vez. No sigue redirecciones externas ni IP privadas', async () => {
  for (const address of [
    '10.0.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '192.168.1.1',
    '100.64.0.1',
    '::1',
    '::ffff:127.0.0.1',
    '224.0.0.1',
  ])
    assert.equal(publicAddress(address), false)
  assert.equal(publicAddress('8.8.8.8'), true)
  const calls: string[] = []
  const checks = await checkSupplierLinks(
    [
      {
        url,
        sources: [
          url,
          'http://example.org',
          'https://127.0.0.1',
          'https://example.org:8080',
          'https://x@y.com/',
        ],
      },
    ],
    async (u) => {
      calls.push(u.href)
      return { code: 302, location: 'https://elsewhere.org/' }
    },
  )
  assert.deepEqual(calls, [url])
  assert.equal(checks[url].status, 'unknown')
})

const idea = { id: '123123123abc', kind: 'Producto' } as Opportunity
const vendor: Vendor = {
  ...card,
  vendor: 'Label Inc',
  item: 'Label',
  us: 'USA',
  basis: 'component',
  pack: 1,
  perSale: 1,
  minimum: 1,
  tiers: [{ from: 1, price: 1 }],
  setup: null,
  freight: null,
  lead: 'TBD',
  stage: 'unknown',
  daysMin: null,
  daysMax: null,
  note: 'TBD',
  checked: '2026-12-13',
}
async function fixture(t: TestContext, links: SupplierLinks = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'onda-check-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const path = join(dir, idea.id + '.json')
  await writeFile(
    path,
    JSON.stringify({ offers: [vendor], links, updated: Date.now() - 60000, running: false }),
  )
  return { dir, path }
}
async function settled(api: ReturnType<typeof supplyService>) {
  for (let i = 0; i < 200; i++) {
    const state = await api(idea.id)
    if (state && !state.running) return state
    await delay(5)
  }
  assert.fail('No terminó la verificación simulada')
}

test('Una baja más reciente que la última búsqueda habilita alternativas y comprueba los enlaces nuevos', async (t) => {
  const { dir } = await fixture(t, { [url]: { status: 'gone', checkedAt: new Date().toISOString() } })
  const replacement = { ...vendor, url: url + '-new' }
  const removed = { ...vendor, vendor: 'Other', url: 'https://example.com/old' }
  const search = t.mock.fn(
    async (_: Opportunity, baseline?: Vendor, _progress?: unknown, retired?: string[]) => {
      assert.deepEqual(baseline, vendor)
      assert.deepEqual(retired, [url])
      return [replacement, removed]
    },
  )
  const check = t.mock.fn(async (offers: Vendor[]) =>
    checkSupplierLinks(offers, async (u) => (u.href === replacement.url ? ok : { code: 404 })),
  )
  const api = supplyService(search, dir, async () => idea, check)
  assert.deepEqual((await api(idea.id))?.offers, [])
  assert.equal(check.mock.callCount(), 0)
  assert.ok((await api(idea.id, 'start'))?.running)
  const result = await settled(api)
  assert.deepEqual(result.offers, [{ ...replacement, sources: [] }])
  assert.equal(result.links?.[replacement.url].status, 'ok')
  assert.equal(result.links?.[removed.url].status, 'gone')
  assert.equal((await api(idea.id, 'start'))?.running, false)
  assert.equal(search.mock.callCount(), 1)
})

test('Si falla la búsqueda, una ficha que dio 410 no reaparece al reiniciar', async (t) => {
  const { dir, path } = await fixture(t)
  const api = supplyService(
    async () => {
      throw Error('offline')
    },
    dir,
    async () => idea,
    (offers) => checkSupplierLinks(offers, async () => ({ code: 410 })),
  )
  await api(idea.id, 'refresh')
  assert.ok((await settled(api)).error)
  assert.equal(JSON.parse(await readFile(path, 'utf8')).links[url].status, 'gone')
  const restored = supplyService(undefined, dir, async () => idea)
  assert.deepEqual((await restored(idea.id))?.offers, [])
})
