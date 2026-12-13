import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { openEngine } from '../server/vendure.ts'
import { flagship, makePlan, shopProduct, type PilotShop } from '../src/commerce.ts'
import type { ResearchRun } from '../src/research.ts'
import { storeCopy } from '../src/store-copy.ts'
import { assumptions } from '../src/supply.ts'

const { ideas }: ResearchRun = JSON.parse(await readFile('data/ultimo-informe.json', 'utf8'))
function shop(id = flagship): PilotShop {
  const idea = ideas.find((o) => o.id === id)!
  const plan = makePlan(idea, assumptions(idea, 200), {
    channel: 'tiktok',
    creators: 2,
    fee: 100,
    hook: idea.hook,
    listing: storeCopy(idea),
  })
  return { id: randomUUID(), plan, created: new Date().toISOString(), orders: [] }
}

function sell(s: PilotShop, qty: number) {
  s.orders.push({
    key: randomUUID(),
    number: 1001 + s.orders.length,
    channel: 'tiktok',
    medium: 'paid_social',
    total: s.plan.price * qty,
    qty,
    date: new Date().toISOString(),
  })
}

// The worker uses only a temporary private database. Read the persisted Vendure
// rows independently to catch duplicate adjustments or accidentally live products.
function movements(dir: string, variantId: string) {
  const db = new DatabaseSync(join(dir, 'catalog.db'), { readOnly: true })
  try {
    const product = db
      .prepare(
        'SELECT p.enabled AS product, v.enabled AS variant FROM product_variant v JOIN product p ON p.id = v.productId WHERE v.id=?',
      )
      .get(variantId)
    assert.equal(product?.product, 0)
    assert.equal(product?.variant, 0)
    return db
      .prepare('SELECT quantity FROM stock_movement WHERE productVariantId=? ORDER BY id')
      .all(variantId)
      .map((m) => m.quantity)
  } finally {
    db.close()
  }
}

test('Vendure privado con catálogo e inventario reales en SQLite temporal', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'onda-vendure-test-'))
  let engine: Awaited<ReturnType<typeof openEngine>>
  t.after(async () => {
    try {
      await engine?.close()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
  engine = await openEngine(dir)
  const first = shop()
  assert.equal(await engine.sync(first, false), undefined)
  assert.equal(await engine.image(first.id, 0), undefined)

  const entry = await engine.sync(first, true)
  assert.ok(entry)
  await t.test('Se puede leer la ficha con ambas imágenes y el producto sigue deshabilitado', async () => {
    assert.deepEqual(entry, {
      engine: 'Vendure',
      channel: 'onda-' + first.id,
      productId: entry.productId,
      variantId: entry.variantId,
      ...shopProduct(first.plan),
      available: 100,
      enabled: false,
      images: [0, 1].map((i) => '/api/pilots/' + first.id + '/images/' + i),
    })
    assert.deepEqual(await engine.sync(first, false), entry)
    assert.deepEqual(await engine.sync(first, true), entry)
    assert.deepEqual(movements(dir, entry.variantId), [100])
    for (const [index, path] of ['public/relay.png', 'public/relay-life.png'].entries()) {
      const bytes = await engine.image(first.id, index)
      assert.ok(bytes?.equals(await readFile(path)))
    }
    assert.equal(await engine.image(first.id, 2), undefined)
    assert.equal(await engine.image(randomUUID(), 0), undefined)
  })

  const second = shop()
  second.plan.price = 29.95
  second.plan.listing.title = 'Handoff Board · Second Edition'
  second.plan.listing.description = 'An alternate test description.'
  const alternate = await engine.sync(second, true)
  assert.ok(alternate)
  await t.test('Dos tiendas con el mismo SKU tienen fichas, precios y canales independientes', async () => {
    assert.notEqual(entry.channel, alternate.channel)
    assert.notEqual(entry.productId, alternate.productId)
    assert.notEqual(entry.variantId, alternate.variantId)
    assert.notDeepEqual(entry.images, alternate.images)
    assert.equal(entry.sku, alternate.sku)
    assert.equal(alternate.title, second.plan.listing.title)
    assert.equal(alternate.description, shopProduct(second.plan).description)
    assert.equal(alternate.price, 29.95)
    await assert.rejects(engine.sync({ ...first, plan: second.plan }, true), /ficha/)
    assert.deepEqual(await engine.sync(first, false), entry)
  })

  await t.test(
    'Una compra descuenta una unidad, la lectura no ajusta stock y el reintento no duplica',
    async () => {
      sell(first, 1)
      await assert.rejects(engine.sync(first, false), /stock/)
      assert.deepEqual(movements(dir, entry.variantId), [100])
      const expected = { ...entry, available: 99 }
      assert.deepEqual(await engine.sync(first, true), expected)
      assert.deepEqual(await engine.sync(first, true), expected)
      assert.deepEqual(await engine.sync(first, false), expected)
      assert.deepEqual(movements(dir, entry.variantId), [100, -1])
      assert.deepEqual(await engine.sync(second, false), alternate)
    },
  )

  await t.test(
    'El reinicio conserva la ficha, permite agotar stock y rechaza cantidades negativas',
    async () => {
      await engine.close()
      engine = await openEngine(dir)
      assert.deepEqual(await engine.sync(first, false), { ...entry, available: 99 })
      assert.ok((await engine.image(first.id, 0))?.equals(await readFile('public/relay.png')))
      sell(first, 99)
      assert.deepEqual(await engine.sync(first, true), { ...entry, available: 0 })
      assert.deepEqual(await engine.sync(first, true), { ...entry, available: 0 })
      assert.deepEqual(await engine.sync(first, false), { ...entry, available: 0 })
      const oversold = structuredClone(first)
      sell(oversold, 1)
      await assert.rejects(engine.sync(oversold, true), /Inventario/)
      assert.deepEqual(movements(dir, entry.variantId), [100, -1, -99])
      assert.deepEqual(await engine.sync(second, false), alternate)
      assert.deepEqual(movements(dir, alternate.variantId), [100])
    },
  )

  await t.test(
    'Cada idea del informe crea su propia ficha con su precio, cantidad e imágenes PNG',
    async () => {
      const channels = new Set([entry.channel])
      for (const idea of ideas.filter((o) => o.id !== flagship)) {
        const s = shop(idea.id)
        const item = await engine.sync(s, true)
        assert.ok(item)
        assert.equal(item.enabled, false)
        assert.equal(item.sku, s.plan.listing.sku)
        assert.equal(item.price, s.plan.price)
        assert.equal(item.available, s.plan.units)
        assert.equal(item.description, shopProduct(s.plan).description)
        assert.equal(item.images.length, 2)
        for (const index of [0, 1]) {
          const image = await engine.image(s.id, index)
          assert.equal(image?.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
        }
        channels.add(item.channel)
      }
      assert.equal(channels.size, ideas.length)
    },
  )
})
