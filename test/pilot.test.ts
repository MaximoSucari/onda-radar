import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { test, type TestContext } from 'node:test'
import { pilotRoutes } from '../server/pilot.ts'
import { makePlan, totals, type PilotShop } from '../src/commerce.ts'
import { storeCopy } from '../src/store-copy.ts'
import type { ResearchRun } from '../src/research.ts'
import { assumptions } from '../src/supply.ts'

const { ideas }: ResearchRun = JSON.parse(await readFile('data/ultimo-informe.json', 'utf8'))
const planFor = (o: ResearchRun['ideas'][number]) =>
  makePlan(o, assumptions(o, 200), {
    listing: storeCopy(o),
    channel: 'instagram',
    creators: 2,
    fee: 100,
    hook: o.hook,
  })
const plan = { ...planFor(ideas[1]), units: 5, price: 19.99, stockCost: 1.123456 }
const root = '/api/pilots'
const host = '127.0.0.1:4173'
const headers = { host, origin: 'http://' + host, 'content-type': 'application/json', 'x-onda-store': '1' }
const order = { key: randomUUID(), qty: 3, channel: 'instagram' }
type Reply = { status: number; body: PilotShop }

async function fixture(t: TestContext) {
  const base = await mkdtemp(join(tmpdir(), 'onda-pilots-'))
  t.after(() => rm(base, { force: true, recursive: true }))
  const dir = join(base, 'pilots')
  const id = randomUUID()
  const path = root + '/' + id
  // Each request is isolated, including its handler. No network or real store is involved.
  async function call(
    url: string,
    body?: unknown,
    method = body === undefined ? 'GET' : 'POST',
    custom = method === 'GET' ? { host } : headers,
  ) {
    const req = Object.assign(
      Readable.from(
        body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))],
      ),
      { method, headers: custom },
    ) as IncomingMessage
    let reply: Reply | undefined
    const run = pilotRoutes((_, value, status = 200) => {
      assert.ok(!reply)
      if (status >= 400) assert.deepEqual(Object.keys(value as object), ['error'])
      reply = { status, body: value as PilotShop }
    }, dir)
    await run(req, {} as ServerResponse, new URL(url, headers.origin))
    assert.ok(reply)
    return reply
  }
  return {
    dir,
    id,
    path,
    call,
    create: () => call(root, { key: id, plan }),
    submit: (o: unknown) => call(path + '/orders', o),
  }
}

test('Se pueden abrir las diez tiendas y conservar exactamente el precio, canal y oferta', async (t) => {
  const { call } = await fixture(t)
  for (const idea of ideas) {
    const key = randomUUID(),
      input = planFor(idea)
    const created = await call(root, { key, plan: input })
    assert.equal(created.status, 200)
    assert.equal(created.body.id, key)
    assert.deepEqual(created.body.plan, input)
    assert.deepEqual(created.body.orders, [])
    assert.deepEqual(await call(root + '/' + key), created)
  }
})
test('El mismo intento concurrente crea una única tienda privada y un solo pedido', async (t) => {
  const { id, dir, path, call, create, submit } = await fixture(t)
  const launches = await Promise.all(Array.from({ length: 8 }, create))
  assert.equal(launches[0].status, 200)
  for (const launch of launches) assert.deepEqual(launch, launches[0])
  assert.equal((await stat(dir)).mode & 0o777, 0o700)
  assert.equal((await stat(join(dir, 'shops.db'))).mode & 0o777, 0o600)
  const entries = await Promise.all(Array.from({ length: 12 }, () => submit(order)))
  assert.equal(entries[0].status, 200)
  for (const entry of entries) assert.deepEqual(entry, entries[0])
  assert.equal(entries[0].body.orders.length, 1)
  const [record] = entries[0].body.orders
  assert.deepEqual(record, { ...order, date: record.date, number: 1001, total: 59.97 })
  assert.ok(Number.isFinite(Date.parse(record.date)))
  assert.deepEqual(await call(path), entries[0])
  assert.deepEqual(await create(), entries[0])
  assert.equal((await call(root, { key: id, plan: { ...plan, price: 9 } })).status, 409)
  assert.equal((await submit({ ...order, qty: 1 })).status, 409)
  assert.equal((await submit({ ...order, channel: 'direct' })).status, 409)
  assert.deepEqual(await call(path), entries[0])
})

test('Los pedidos simultáneos respetan la última unidad y no duplican la venta al recargar', async (t) => {
  const { path, call, create, submit } = await fixture(t)
  await create()
  const first = await submit({ ...order, qty: 4 })
  assert.equal(first.body.orders[0].total, 79.96)
  const attempts = await Promise.all(
    Array.from({ length: 10 }, () => submit({ key: randomUUID(), qty: 1, channel: 'direct' })),
  )
  assert.equal(attempts.filter((r) => r.status === 200).length, 1)
  assert.equal(attempts.filter((r) => r.status === 409).length, 9)
  const final = await call(path)
  assert.deepEqual(
    final.body.orders.map((o) => [o.number, o.channel]),
    [
      [1001, 'instagram'],
      [1002, 'direct'],
    ],
  )
  assert.equal(totals(final.body).remaining, 0)
  assert.equal(totals(final.body).gross, 99.95)
  assert.deepEqual(await submit({ ...order, qty: 4 }), final)
  assert.equal((await submit({ ...order, key: randomUUID(), qty: 1 })).status, 409)
})
test('El cliente no puede alterar los importes, atribuir otro canal ni guardar datos personales', async (t) => {
  const { path, call, create, submit } = await fixture(t)
  assert.equal((await call(path)).status, 404)
  assert.equal((await submit(order)).status, 404)
  const original = await create()
  for (const patch of [
    { qty: 0 },
    { qty: 1.5 },
    { qty: '3' },
    { qty: -1 },
    { qty: null },
    { qty: 1e9 },
    { channel: 'tiktok' },
    { channel: '' },
    { number: 101 },
    { total: 1 },
    { price: 0 },
    { email: 'buyer@example.org' },
    { key: 'bad' },
  ]) {
    assert.equal((await submit({ ...order, ...patch })).status, 400)
  }
  assert.equal((await submit({ ...order, qty: 6 })).status, 409)
  assert.deepEqual(await call(path), original)
})
test('Se validan límites comerciales y textos antes de grabar cualquier tienda', async (t) => {
  const { id, call, path } = await fixture(t)
  for (const patch of [
    { price: 0 },
    { price: 1.234 },
    { price: 1e12 },
    { units: 0 },
    { units: 1.5 },
    { units: -1 },
    { minLot: -5 },
    { leadDays: 0.3 },
    { creators: '2' },
    { fee: -1 },
    { stockCost: 0.0000001 },
    { variable: -1 },
    { purchase: null },
    { overhead: 1e10 },
    { vendor: 'a@example.org' },
    { hook: '<script>alert(0)</script>' },
    { hook: '555 123 4567' },
    { hook: '(555) 123-4567' },
    { hook: '1234 1234 1234 1234' },
    { source: 'manual' },
    { channel: 'x' },
    { buyer: {} },
    { ideaId: '../../etc' },
    { listing: {} },
    { listing: { ...plan.listing, benefits: ['short'] } },
    { listing: { ...plan.listing, sku: '=5+5' } },
    { listing: { ...plan.listing, description: 'x'.repeat(2500) } },
  ]) {
    assert.equal(
      (await call(root, { key: id, plan: { ...plan, ...patch } })).status,
      400,
      JSON.stringify(patch),
    )
  }
  assert.equal((await call(path)).status, 404)
  assert.equal(
    (await call(root, { key: id, plan: { ...plan, creators: 0, fee: 0, leadDays: 0, minLot: 0 } })).status,
    200,
  )
})
test('Solo se aceptan rutas, métodos, origen local y cabeceras de Onda', async (t) => {
  const { path, id, call } = await fixture(t)
  const body = { key: id, plan }
  assert.equal((await call(root)).status, 405)
  assert.equal((await call(path, body)).status, 405)
  assert.equal((await call(path + '/orders')).status, 405)
  assert.equal((await call(root + '/not-an-id')).status, 404)
  assert.equal((await call(root + '/%2Fetc')).status, 404)
  for (const opts of [
    { host },
    { ...headers, origin: 'https://example.org' },
    { ...headers, 'x-onda-store': '0' },
  ]) {
    assert.equal((await call(root, body, 'POST', opts)).status, 403)
  }
  assert.equal((await call(root, body, 'POST', { ...headers, 'content-type': 'text/plain' })).status, 415)
  assert.equal((await call(root, '{')).status, 400)
  assert.equal((await call(root, 'x'.repeat(32769))).status, 413)
  assert.equal((await call(root, { ...body, notes: 'other' })).status, 400)
  assert.equal((await call(path)).status, 404)
})
test('Una base corrupta no se reemplaza ni comunica detalles del sistema', async (t) => {
  const { dir, create, call, path } = await fixture(t)
  await create()
  const file = join(dir, 'shops.db')
  await writeFile(file, 'invalid local database')
  const response = await call(path)
  assert.equal(response.status, 500)
  assert.equal((await create()).status, 500)
  assert.equal(await readFile(file, 'utf8'), 'invalid local database')
})
