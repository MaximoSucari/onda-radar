import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Readable } from 'node:stream'
import { test, type TestContext } from 'node:test'
import { pilotRoutes, type PilotEngine } from '../server/pilot.ts'
import { makePlan, shopProduct, totals, type PilotShop } from '../src/commerce.ts'
import type { ResearchRun } from '../src/research.ts'
import { storeCopy } from '../src/store-copy.ts'
import { assumptions } from '../src/supply.ts'

const report: ResearchRun = JSON.parse(await readFile('data/ultimo-informe.json', 'utf8'))
const idea = report.ideas.find((x) => x.en === 'Family Handoff Board')!
const plan = {
  ...makePlan(idea, assumptions(idea, 200), {
    listing: storeCopy(idea),
    channel: 'tiktok',
    creators: 2,
    fee: 100,
    hook: idea.hook,
  }),
  units: 5,
  demand: 'test' as const,
}
const campaign = {
  channel: 'instagram',
  creators: 4,
  fee: 123.45,
  hook: 'A different opening',
  demand: 'scale',
}
const order = { key: randomUUID(), channel: 'tiktok', qty: 2, medium: 'paid_social' }
const root = '/api/pilots'
const host = '127.0.0.1:4173'
const headers = { host, origin: 'http://' + host, 'content-type': 'application/json', 'x-onda-store': '1' }
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'onda-pilot-engine-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const id = randomUUID()
  const url = root + '/' + id
  const mock = {
    starts: 0,
    reads: 0,
    writes: 0,
    images: [] as number[],
    legacy: false,
    fail: false,
    concurrent: 0,
    maxConcurrent: 0,
  }
  const engine: PilotEngine = {
    async sync(shop, write) {
      if (write) mock.writes++
      else mock.reads++
      mock.concurrent++
      mock.maxConcurrent = Math.max(mock.maxConcurrent, mock.concurrent)
      try {
        await new Promise<void>((resolve) => setImmediate(resolve))
        if (mock.fail) throw Error('private database error')
        if (mock.legacy && !write) return
        mock.legacy = false
        return {
          engine: 'Vendure',
          channel: shop.id,
          productId: '1',
          variantId: '1',
          ...shopProduct(shop.plan),
          available: totals(shop).remaining,
          enabled: false,
          images: [url + '/images/0'],
        }
      } finally {
        mock.concurrent--
      }
    },
    async image(shopId, index) {
      mock.images.push(index)
      if (shopId === id && index === 0) return png
    },
  }
  async function call(path: string, body?: unknown, custom: Record<string, string> = headers) {
    const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), {
      method: body ? 'POST' : 'GET',
      headers: custom,
    }) as IncomingMessage
    const response = {
      status: 0,
      body: undefined as unknown as PilotShop,
      headers: {} as Record<string, string>,
      image: undefined as Buffer | undefined,
    }
    const res = {
      writeHead(status: number, h: Record<string, string>) {
        response.status = status
        response.headers = h
        return this
      },
      end(data: Buffer) {
        response.image = data
      },
    } as unknown as ServerResponse
    const run = pilotRoutes(
      (_, value, status = 200) => {
        response.status = status
        response.body = value as PilotShop
      },
      dir,
      async () => {
        mock.starts++
        return engine
      },
    )
    await run(req, res, new URL(path, headers.origin))
    return response
  }
  return {
    id,
    url,
    call,
    dir,
    mock,
    create: () => call(root, { key: id, plan }),
    buy: (input = order) => call(url + '/orders', input),
    edit: () => call(url + '/campaign', campaign),
  }
}

test('La tienda se crea con Vendure y la verificación de GET no produce escrituras', async (t) => {
  const { call, create, url, mock } = await fixture(t)
  assert.equal((await call(url)).status, 404)
  assert.equal(mock.starts, 0)
  const created = await create()
  assert.equal(created.status, 200)
  assert.equal(created.body.catalog?.engine, 'Vendure')
  assert.equal(created.body.catalog?.available, 5)
  assert.equal(created.body.catalog?.enabled, false)
  assert.deepEqual((await call(url)).body, created.body)
  assert.deepEqual([mock.writes, mock.reads], [1, 1])
})

test('El endpoint de imágenes sólo lee PNG del motor, sin abrir pedidos ni publicar archivos arbitrarios', async (t) => {
  const { call, url, mock } = await fixture(t)
  const base = url + '/images/'
  const res = await call(base + '0')
  assert.equal(res.status, 200)
  assert.deepEqual(res.image, png)
  assert.equal(res.headers['Content-Type'], 'image/png')
  assert.equal(res.headers['Cache-Control'], 'private, no-store')
  assert.equal((await call(base + '1')).status, 404)
  for (const bad of ['-1', 'undefined', '%2Fsecrets', '00', '0/other', '0.5', '9007199254740992'])
    assert.equal((await call(base + bad)).status, 404)
  assert.equal((await call(base + '0', {})).status, 405)
  assert.equal((await call(base + '0', undefined, { host, origin: 'https://external.test' })).status, 403)
  assert.deepEqual(mock.images, [0, 1])
  assert.deepEqual([mock.reads, mock.writes], [0, 0])
})

test('La edición de campaña es idempotente, no modifica el catálogo y se bloquea con el primer pedido', async (t) => {
  const { call, create, edit, url, buy } = await fixture(t)
  assert.equal((await edit()).status, 404)
  const original = await create()
  const updated = await edit()
  assert.equal(updated.status, 200)
  assert.deepEqual(updated.body, { ...original.body, plan: { ...plan, ...campaign } })
  assert.deepEqual(await edit(), updated)
  assert.deepEqual(await call(url), updated)
  assert.deepEqual(await create(), updated)
  assert.equal((await buy()).status, 400)
  const checkout = await buy({ ...order, channel: 'instagram', medium: 'ugc' })
  assert.equal(checkout.status, 200)
  assert.equal(checkout.body.catalog?.available, 3)
  assert.equal((await edit()).status, 409)
  assert.deepEqual(await call(url), checkout)
})

test('Las preferencias y el costo de adquisición se validan dentro y fuera de la campaña', async (t) => {
  const { call, id, url, create, edit, mock } = await fixture(t)
  for (const patch of [
    { demand: 'direct' },
    { demand: null },
    { cac: -1 },
    { cac: '8' },
    { cac: null },
    { cac: 1.2345678 },
  ]) {
    assert.equal((await call(root, { key: id, plan: { ...plan, ...patch } })).status, 400)
  }
  const path = url + '/campaign'
  assert.equal((await call(path)).status, 405)
  assert.equal((await call(path, campaign, { host })).status, 403)
  assert.equal((await call(path, campaign, { ...headers, 'content-type': 'text/plain' })).status, 415)
  for (const patch of [
    { demand: undefined },
    { demand: 'typo' },
    { channel: 'direct' },
    { creators: -1 },
    { creators: 1.5 },
    { fee: -1 },
    { hook: 'bad@example.org' },
    { price: 0 },
    { units: 10 },
    { cac: 0 },
    { other: {} },
  ]) {
    assert.equal((await call(path, { ...campaign, ...patch })).status, 400)
  }
  assert.equal(mock.starts, 0)
  await create()
  assert.equal((await call(path, { ...campaign, demand: 'ugc' })).status, 200)
  assert.equal((await edit()).status, 200)
})

test('Una venta orgánica, una de anuncio y una directa conservan su medio y se deduplican', async (t) => {
  const { call, url, buy, create } = await fixture(t)
  await create()
  for (const medium of ['email', 'paid', '', false, null, 123])
    assert.equal((await call(url + '/orders', { ...order, medium })).status, 400)
  assert.equal((await buy({ ...order, channel: 'direct' })).status, 400)
  const first = await buy()
  assert.deepEqual(await buy(), first)
  assert.equal((await buy({ ...order, medium: 'ugc' })).status, 409)
  const organic = await buy({ ...order, key: randomUUID(), medium: 'ugc' })
  assert.equal(organic.body.catalog?.available, 1)
  const direct = await call(url + '/orders', { key: randomUUID(), qty: 1, channel: 'direct' })
  assert.equal(direct.body.catalog?.available, 0)
  assert.deepEqual(
    direct.body.orders.map((x) => x.medium),
    ['paid_social', 'ugc', undefined],
  )
  assert.deepEqual(await call(url), direct)
  assert.deepEqual(await buy(), direct)
})

test('Con dos handlers concurrentes la cola serializa la sincronización y no descuenta dos veces', async (t) => {
  const { create, buy, mock } = await fixture(t)
  await create()
  const attempts = await Promise.all(Array.from({ length: 8 }, () => buy()))
  assert.equal(mock.maxConcurrent, 1)
  for (const result of attempts) {
    assert.equal(result.status, 200)
    assert.equal(result.body.catalog?.available, 3)
    assert.equal(result.body.orders.length, 1)
  }
})

test('Una falla del motor revierte el alta, el pedido o la campaña en SQLite y permite recuperar la cola', async (t) => {
  const { create, url, call, buy, mock, edit } = await fixture(t)
  mock.fail = true
  const failure = await create()
  assert.equal(failure.status, 502)
  assert.doesNotMatch(JSON.stringify(failure), /private database error/)
  assert.equal((await call(url)).status, 404)
  mock.fail = false
  const initial = await create()
  mock.fail = true
  assert.equal((await buy()).status, 502)
  assert.equal((await edit()).status, 502)
  mock.fail = false
  assert.deepEqual(await call(url), initial)
  const success = await buy()
  assert.equal(success.body.catalog?.available, 3)
  assert.equal(success.body.orders[0].number, 1001)
})

test('Una base anterior se migra sin perder pedidos ni atribuirles un medio inventado', async (t) => {
  const { dir, id, url, call, buy, mock } = await fixture(t)
  const legacy = { ...plan }
  delete legacy.cac
  Reflect.deleteProperty(legacy, 'demand')
  const db = new DatabaseSync(join(dir, 'shops.db'))
  const key = randomUUID(),
    date = '2026-12-13T04:00:00.000Z'
  try {
    db.exec(`CREATE TABLE shops (id TEXT PRIMARY KEY, created TEXT NOT NULL, plan TEXT NOT NULL) STRICT;
     CREATE TABLE orders (shop TEXT REFERENCES shops(id),key TEXT NOT NULL, number INTEGER NOT NULL,qty INTEGER NOT NULL,channel TEXT NOT NULL,date TEXT NOT NULL, PRIMARY KEY(shop,key)) STRICT;`)
    db.prepare('INSERT INTO shops VALUES(?,?,?)').run(id, date, JSON.stringify(legacy))
    db.prepare('INSERT INTO orders VALUES(?,?,?,?,?,?)').run(id, key, 1001, 1, 'direct', date)
  } finally {
    db.close()
  }
  mock.legacy = true
  const prior = await call(url)
  assert.equal(prior.status, 200)
  assert.equal(prior.body.catalog, undefined)
  assert.deepEqual(prior.body.plan, legacy)
  assert.equal(mock.writes, 0)
  const updated = await buy()
  assert.equal(updated.body.catalog?.available, 2)
  assert.deepEqual(updated.body.orders[0], {
    key,
    number: 1001,
    channel: 'direct',
    qty: 1,
    total: plan.price,
    date,
  })
  assert.equal(updated.body.orders[1].medium, 'paid_social')
  assert.deepEqual(await call(url), updated)
})
