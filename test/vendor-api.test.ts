import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { validated } from '../server/discovery.ts'
import { supplyService } from '../server/supply.ts'
import type { Opportunity } from '../src/research.ts'
import type { Vendor } from '../src/supply.ts'

const idea: Opportunity = {
  id: 'aa00bb11cc22',
  kind: 'Producto',
  title: 'Kit de etiquetas',
  sector: 'Hogar',
  customer: 'Familias',
  problem: 'Frascos sin identificar',
  offer: 'Tres etiquetas por kit',
  rationale: 'Ordenar la cocina',
  pricing: 'Por kit',
  price: 9,
  pilot: 'Diez kits',
  risk: 'Baja demanda',
  en: 'Label kit',
  hook: 'Find your jars',
  sourcing: 'Printable labels',
  evidence: [],
}
const vendor: Vendor = {
  vendor: 'Label Co',
  item: 'Paquete de doce etiquetas',
  url: 'https://example.com/labels',
  us: 'Austin, TX',
  basis: 'component',
  pack: 12,
  perSale: 3,
  minimum: 2,
  tiers: [
    { from: 2, price: 6 },
    { from: 10, price: 5 },
  ],
  setup: 0,
  freight: null,
  lead: '2 a 4 días hábiles de producción',
  stage: 'production',
  daysMin: 2,
  daysMax: 4,
  note: 'Sin empaque',
  sources: ['https://example.com/dispatch'],
  checked: '2026-12-13',
}

test('Solo admite fichas HTTPS públicas abiertas y conserva el respaldo efectivamente consultado', () => {
  const opened = new Set([vendor.url + '/#price', vendor.sources[0]])
  const input = {
    ...vendor,
    checked: undefined,
    sources: [...vendor.sources, 'https://example.com/about', 'http://example.com/dispatch'],
  }
  assert.deepEqual(validated([input], idea, opened, vendor.checked), [vendor])
  assert.deepEqual(validated([vendor], idea, new Set()), [])
  assert.deepEqual(validated([{ ...vendor, url: vendor.url + '?sku=other' }], idea, opened), [])
  for (const url of [
    'http://example.com/labels',
    'https://user:pass@example.com/',
    'https://example.com:8443/',
    'https://127.0.0.1/',
    'https://[::1]/',
    'https://service.internal/',
    'https://host.local/',
    'javascript:void(0)',
  ]) {
    assert.deepEqual(validated([{ ...vendor, url }], idea, new Set([url])), [], url)
  }
})

test('Ordena escalas por paquetes sin alterar piezas por venta y quita duplicados por nombre o dominio', () => {
  const unsorted = { ...vendor, tiers: [...vendor.tiers].reverse(), extra: true }
  const other = { ...vendor, vendor: 'Other', url: 'https://example.org/labels' }
  const offers = validated(
    [unsorted, { ...other, vendor: 'LABEL-CO.' }, { ...other, url: 'https://www.example.com/other' }, other],
    idea,
  )
  assert.deepEqual(offers, [vendor, other])
  assert.equal(unsorted.tiers[0].from, 10)
})

test('Descarta ofertas inválidas sin perder una válida y separa productos de servicios', () => {
  assert.deepEqual(validated(null, idea), [])
  for (const patch of [
    { us: ' ' },
    { note: '<b>oferta</b>' },
    { checked: 'ayer' },
    { stage: 'invented' },
    { basis: 'monthly' },
    { pack: 0 },
    { perSale: 0.5 },
    { minimum: -1 },
    { freight: -1 },
    { setup: Infinity },
    { daysMin: 6 },
    { tiers: [null] },
    { tiers: [{ from: 0, price: 3 }] },
    { tiers: [{ from: 1, price: 0 }] },
    {
      tiers: [
        { from: 1, price: 4 },
        { from: 1, price: 3 },
      ],
    },
  ]) {
    assert.deepEqual(validated([{ ...vendor, ...patch }, vendor], idea), [vendor], JSON.stringify(patch))
  }
  const software = { ...idea, kind: 'Software' as const }
  const monthly = {
    ...vendor,
    basis: 'monthly',
    minimum: 1,
    pack: 1,
    perSale: 1,
    tiers: [{ from: 1, price: 0 }],
  }
  assert.deepEqual(
    validated([vendor, { ...monthly, perSale: 3 }, { ...monthly, pack: 2 }, monthly], software),
    [monthly],
  )
})

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'onda-supply-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const find = t.mock.fn(async (id: string) => (id === idea.id ? idea : undefined))
  const path = join(dir, idea.id + '.json')
  return { dir, find, path }
}
async function settled(service: ReturnType<typeof supplyService>) {
  for (let i = 0; i < 200; i++) {
    const state = await service(idea.id)
    assert.ok(state)
    if (!state.running) return state
    await delay(5)
  }
  assert.fail('La consulta simulada no terminó')
}

test('Rechaza identificadores inválidos y desconocidos sin buscar proveedores ni guardar datos', async (t) => {
  const { dir, find } = await fixture(t)
  const search = t.mock.fn(async () => [vendor])
  const service = supplyService(search, dir, find)
  assert.equal(await service('../' + idea.id, 'start'), undefined)
  assert.equal(find.mock.callCount(), 0)
  assert.equal(await service('000000000000', 'refresh'), undefined)
  assert.equal(find.mock.callCount(), 1)
  assert.equal(search.mock.callCount(), 0)
  assert.deepEqual(await readdir(dir), [])
})

test('Persiste la búsqueda, reutiliza la caché reciente y agrupa actualizaciones concurrentes', async (t) => {
  const { dir, find, path } = await fixture(t)
  const cheaper = { ...vendor, tiers: [{ from: 2, price: 4 }] }
  const other = { ...vendor, vendor: 'Other', url: 'https://example.org/labels' }
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const search = t.mock.fn(async (_idea: Opportunity, baseline?: Vendor) => {
    if (!baseline) return [vendor, other]
    await gate
    return [cheaper]
  })
  const service = supplyService(search, dir, find)
  assert.deepEqual((await service(idea.id))?.offers, [])
  assert.equal(search.mock.callCount(), 0)
  assert.equal((await service(idea.id, 'start'))?.running, true)
  const first = await settled(service)
  assert.deepEqual(first.offers, [vendor, other])
  assert.ok(first.updated)
  const restarted = supplyService(search, dir, find)
  assert.deepEqual(await restarted(idea.id, 'start'), first)
  assert.equal(search.mock.callCount(), 1)
  const pending = await Promise.all([restarted(idea.id, 'refresh'), restarted(idea.id, 'refresh')])
  assert.ok(pending.every((state) => state?.running))
  assert.deepEqual((await restarted(idea.id, 'start'))?.offers, first.offers)
  assert.equal(search.mock.callCount(), 2)
  assert.deepEqual(search.mock.calls[1].arguments.slice(0, 2), [idea, vendor])
  release()
  const refreshed = await settled(restarted)
  assert.deepEqual(refreshed.offers, [cheaper, other])
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), refreshed)
})

test('Vencida la caché, conserva las tarifas anteriores si falla la búsqueda o no aparecen precios', async (t) => {
  const { dir, find, path } = await fixture(t)
  const cached = { running: false, updated: Date.now() - 25 * 3600000, offers: [vendor] }
  await writeFile(path, JSON.stringify(cached))
  const search = t.mock.fn(async () => [{ ...vendor, tiers: [] }])
  search.mock.mockImplementationOnce(async () => {
    throw Error('error de prueba')
  })
  const service = supplyService(search, dir, find)
  for (const action of ['start', 'refresh'] as const) {
    assert.equal((await service(idea.id, action))?.running, true)
    const state = await settled(service)
    assert.ok(state.error)
    assert.deepEqual(state.offers, cached.offers)
    assert.equal(state.updated, cached.updated)
    assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), cached)
  }
  assert.equal(search.mock.callCount(), 2)
})

test('Las diez ideas de la demo tienen dos alternativas con precio, moneda y unidad de venta comparables', async () => {
  const run = JSON.parse(await readFile('data/ultimo-informe.json', 'utf8'))
  for (const o of run.ideas) {
    const raw = JSON.parse(await readFile('data/supply/' + o.id + '.json', 'utf8'))
    const offers = validated(raw, o)
    assert.equal(offers.length, raw.length)
    assert.ok(offers.filter((v) => v.tiers.length).length >= 2)
    assert.equal(new Set(offers.map((v) => v.perSale)).size, 1)
  }
})

test('Durante la búsqueda muestra los sitios abiertos sin duplicarlos y después conserva el detalle', async (t) => {
  const { dir, find } = await fixture(t)
  const service = supplyService(
    async (_, __, progress) => {
      progress?.('example.com')
      progress?.('example.com')
      progress?.('example.org')
      return [vendor]
    },
    dir,
    find,
  )
  await service(idea.id, 'start')
  assert.deepEqual((await settled(service)).domains, ['example.com', 'example.org'])
  assert.deepEqual((await supplyService(undefined, dir, find)(idea.id))?.domains, [
    'example.com',
    'example.org',
  ])
})
