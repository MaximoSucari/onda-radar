import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  flagship,
  makePlan,
  outcome,
  runway,
  shopPath,
  totals,
  type PilotPlan,
  type PilotShop,
} from '../src/commerce.ts'
import type { Opportunity, ResearchRun } from '../src/research.ts'
import { storeCopy } from '../src/store-copy.ts'
import { assumptions, estimate, type Vendor } from '../src/supply.ts'

const { ideas }: ResearchRun = JSON.parse(readFileSync('data/ultimo-informe.json', 'utf8'))
const archive: ResearchRun = JSON.parse(readFileSync('data/archivo-usa.json', 'utf8'))
const vendors = (id: string): Vendor[] => JSON.parse(readFileSync('data/supply/' + id + '.json', 'utf8'))
const creative = (idea: Opportunity) => ({
  channel: 'tiktok' as const,
  creators: 2,
  fee: 100,
  hook: idea.hook,
  listing: storeCopy(idea),
})
const board = ideas.find((i) => i.id === flagship)!
const inputs = assumptions(board, 200)
const catalog = vendors(flagship)
const vendor = catalog.find((v) => v.vendor === '4AllPromos')!
const plan = makePlan(board, inputs, creative(board), { vendor })
const date = '2026-12-13T12:00:00.000Z'

function shop(plan: PilotPlan): PilotShop {
  return { id: 'demo', created: date, plan, orders: [] }
}

function withOrders(): PilotShop {
  const s = shop(plan)
  s.orders.push(
    { key: 'a', number: 1, qty: 2, total: 48, channel: 'direct', date },
    { key: 'b', number: 2, qty: 3, total: 72, channel: 'tiktok', date },
  )
  return s
}

test('El lote de 100 tableros paga el pedido completo al inicio y recupera la caja en la venta 40', () => {
  assert.equal(plan.source, 'catalog')
  assert.equal(plan.units, 100)
  assert.equal(plan.minLot, 100)
  assert.equal(plan.purchase, 207)
  const start = outcome(plan, 0)
  assert.equal(start.cash, -436)
  assert.equal(start.inventory, 182)
  assert.equal(start.profit, -254)
  assert.equal(start.margin, null)
  assert.equal(start.payback, 40)
  assert.ok(outcome(plan, 39).cash < 0)
  assert.ok(outcome(plan, 40).cash >= 0)
  const end = outcome(plan, 100)
  assert.equal(end.gross, 2400)
  assert.equal(end.remaining, 0)
  assert.equal(end.inventory, 0)
  assert.equal(end.cash, 680)
  assert.equal(end.profit, estimate(vendor, inputs)!.profit)
})

test('Un mínimo de 300 con 100 ventas conserva el valor de los 200 tableros restantes fuera de la caja', () => {
  const bulk = catalog.find((v) => v.minimum === 300)!
  const p = makePlan(board, inputs, creative(board), { vendor: bulk })
  assert.equal(p.units, 300)
  assert.equal(p.minLot, 300)
  assert.equal(p.purchase, 610)
  const result = outcome(p, 100)
  assert.equal(result.remaining, 200)
  assert.equal(result.cash, 277)
  assert.equal(result.inventory, 406.67)
  assert.equal(result.profit, 683.67)
  assert.equal(result.profit, estimate(bulk, inputs)!.profit)
  assert.equal(result.payback, 76)
})

test('La campaña cobra una vez la tarifa por creador aunque cambie el presupuesto inicial', () => {
  const updated = makePlan(board, inputs, { ...creative(board), creators: 3, fee: 125 }, { vendor })
  for (const sold of [0, 5, 100]) {
    const before = outcome(plan, sold)
    const after = outcome(updated, sold)
    assert.equal(after.fixed, 375 + inputs.overhead)
    assert.equal(after.cash, before.cash - 175)
    assert.equal(after.profit, before.profit - 175)
    assert.equal(after.inventory, before.inventory)
  }
})

test('El enlace de campaña identifica el origen y el balance suma una vez cada unidad de ambos canales', () => {
  const s = withOrders()
  assert.equal(shopPath(s), '/?store=demo')
  assert.equal(shopPath(s, true), '/?store=demo&utm_source=tiktok&utm_campaign=' + flagship)
  const result = totals(s)
  assert.equal(result.sold, 5)
  assert.equal(result.gross, 120)
  assert.equal(result.cash, -380.2)
  assert.equal(result.remaining, 95)
  assert.equal(result.inventory, 172.9)
  assert.equal(result.profit, -207.3)
})

test('La reposición respeta el mínimo y la demanda proyectada sin cambiar pedidos, stock ni caja', () => {
  const s = withOrders()
  const initial = structuredClone(s)
  assert.deepEqual(runway(s, 0), { target: 0, days: null, order: 0 })
  assert.deepEqual(runway(s, 5), { target: 85, days: 19, order: 0 })
  assert.deepEqual(runway(s, 6), { target: 102, days: 15, order: 100 })
  assert.deepEqual(runway(s, 10), { target: 170, days: 9, order: 145 })
  assert.deepEqual(s, initial)
  assert.deepEqual(totals(s), totals(initial))
})

test('Una cotización con entrega confirmada usa su plazo en la reposición', () => {
  const offer: Vendor = { ...vendor, stage: 'delivery', daysMax: 9 }
  const quoted = makePlan(board, inputs, creative(board), { vendor: offer, quoted: true })
  assert.equal(quoted.source, 'quote')
  assert.deepEqual(runway(shop(quoted), 6), { target: 72, days: 16, order: 0 })
  const demo = makePlan(board, inputs, creative(board), { vendor: offer, quoted: true, sample: true })
  assert.equal(demo.source, 'estimate')
})

test('Las alternativas bajo demanda conservan el precio de prueba y el costo de cada lote en el simulador', () => {
  const products = ideas.filter((o) => o.id !== flagship)
  assert.equal(products.length, 9)
  for (const product of products) {
    const a = assumptions(product, 200)
    const offers = vendors(product.id)
    assert.ok(offers.length >= 2)
    for (const offer of offers) {
      const comparison = estimate(offer, a)
      assert.ok(comparison)
      const selected = makePlan(product, a, creative(product), { vendor: offer })
      assert.equal(selected.vendor, offer.vendor)
      assert.equal(selected.price, product.price)
      assert.equal(selected.purchase, comparison.purchase)
      assert.equal(selected.units, comparison.capacity)
      assert.equal(outcome(selected, a.sales).profit, comparison.profit)
    }
  }
})

for (const [id, kind, cost, cash, payback] of [
  ['85199446ca18', 'Software', 12, 540, 9],
  ['78920c43f383', 'Servicio', 79, -33.5, null],
] as const) {
  test(kind + ' descuenta el costo del proveedor una sola vez y no capitaliza inventario', () => {
    const idea = archive.ideas.find((i) => i.id === id)!
    assert.equal(idea.kind, kind)
    const a = assumptions(idea, 200)
    const p = makePlan(idea, a, creative(idea), { vendor: vendors(id)[0] })
    assert.equal(p.units, a.sales)
    assert.equal(p.purchase, cost)
    assert.equal(p.minLot, 0)
    assert.equal(p.stockCost, 0)
    assert.equal(outcome(p, 0).inventory, 0)
    assert.deepEqual(runway(shop(p), 10), { target: 0, days: null, order: 0 })
    const end = outcome(p, a.sales)
    assert.equal(end.cash, cash)
    assert.equal(end.profit, cash)
    assert.equal(end.payback, payback)
  })
}
