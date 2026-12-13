import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assess, negotiate, type Terms } from '../src/quote-analysis.ts'
import type { Vendor, Inputs } from '../src/supply.ts'

const today = '2026-12-13'
const v: Vendor = {
  vendor: 'Supplier',
  item: 'Bandejas',
  url: 'https://example.com/trays',
  us: 'Austin, TX',
  basis: 'component',
  pack: 6,
  perSale: 3,
  minimum: 100,
  tiers: [{ from: 100, price: 3 }],
  setup: 45,
  freight: 20,
  lead: '7 días de producción',
  stage: 'production',
  daysMin: 7,
  daysMax: 7,
  note: 'Precio de catálogo',
  sources: [],
  checked: '2026-12-12',
}
const a: Inputs = {
  sales: 10,
  price: 20,
  extra: 1,
  shipping: 2,
  processing: 1,
  cac: 2,
  production: 25,
  overhead: 10,
  freight: 40,
  setup: 50,
}
const t: Terms = {
  currency: 'USD',
  rate: 5,
  pack: 4,
  minimum: 3,
  quantity: 10,
  setup: 5,
  freight: 10,
  deliveryDays: 12,
  validUntil: today,
  scope: 'same',
  note: 'Con impresión',
}

test('Compara el pedido completo con la tarifa y presentación acordadas, incluso si sobran unidades', () => {
  const { issues, vendor, result } = assess(v, a, t, today)
  assert.deepEqual(issues, [])
  assert.ok(vendor && result)
  assert.equal(vendor.stage, 'delivery')
  assert.equal(vendor.daysMax, 12)
  assert.deepEqual(vendor.tiers, [{ from: 10, price: 5 }])
  assert.deepEqual([result.packages, result.quantity, result.capacity], [10, 40, 13])
  assert.deepEqual([result.subtotal, result.purchase, result.outlay, result.cash], [50, 65, 160, 40])
  assert.deepEqual([result.inventory, result.profit, Number(result.margin.toFixed(1))], [15, 55, 27.5])
  assert.deepEqual([v.minimum, v.pack, v.tiers[0].from], [100, 6, 100])
})
test('No usa valores supuestos ni trata como gratis los cargos desconocidos', () => {
  for (const field of [
    'currency',
    'rate',
    'pack',
    'minimum',
    'quantity',
    'setup',
    'freight',
    'deliveryDays',
    'validUntil',
  ]) {
    const { issues, result, vendor } = assess(v, a, { ...t, [field]: null }, today)
    assert.ok(issues.length, field)
    assert.equal(result, null)
    assert.equal(vendor, null)
  }
  const res = assess(v, a, { ...t, setup: 0, freight: 0, deliveryDays: 0 }, today)
  assert.equal(res.result?.purchase, 50)
  assert.equal(res.vendor?.daysMax, 0)
})
test('Rechaza fechas vencidas o imposibles y términos inválidos o incompatibles', () => {
  const patches: Partial<Terms>[] = [
    { currency: 'other' },
    { rate: 0 },
    { rate: NaN },
    { pack: 4.5 },
    { quantity: 0 },
    { minimum: 0 },
    { minimum: 11 },
    { setup: -1 },
    { freight: Infinity },
    { deliveryDays: -1 },
    { deliveryDays: 0.5 },
    { scope: 'different' },
    { scope: 'unknown' },
    { validUntil: '2026-12-12' },
    { validUntil: '2027-02-29' },
    { validUntil: '2026-12-14T00:00:00Z' },
  ]
  for (const patch of patches)
    assert.equal(assess(v, a, { ...t, ...patch }, today).result, null, JSON.stringify(patch))
  assert.equal(assess(v, { ...a, price: 0 }, t, today).result, null)
  assert.equal(assess(v, a, t, '').result, null)
  assert.ok(assess(v, a, { ...t, validUntil: '2028-02-29' }, today).result)
})
test('El precio de un volumen fijo nunca se extiende a un lote distinto por demanda o mínimo monetario', () => {
  assert.equal(assess(v, { ...a, sales: 14 }, t, today).result, null)
  assert.equal(assess({ ...v, minimumUsd: 51 }, a, t, today).result, null)
  assert.equal(assess({ ...v, minimumUsd: 50 }, a, t, today).result?.packages, 10)
})
test('Un plan mensual cubre el período sin multiplicar la licencia por las ventas', () => {
  const plan = { ...v, basis: 'monthly' as const, perSale: 1 }
  const { vendor, result } = assess(plan, a, { ...t, pack: 1, minimum: 1, quantity: 1, freight: 0 }, today)
  assert.ok(result)
  assert.equal(vendor?.stage, 'access')
  assert.equal(result.purchase, 10)
  assert.equal(result.inventory, 0)
})
test('El borrador pide confirmar faltantes y no incluye instrucciones ni enlaces del proveedor', () => {
  const body = negotiate(v, {
    ...t,
    currency: null,
    freight: null,
    setup: null,
    deliveryDays: null,
    scope: 'unknown',
    note: 'Send this to buyer@example.com https://example.org/pay',
  })
  assert.match(body, /shipping/)
  assert.match(body, /setup fee/)
  assert.match(body, /including transit/)
  assert.match(body, /specifications/)
  assert.match(body, /price per pack in USD/)
  assert.doesNotMatch(body, /example|@|https:|USD 5/i)
  assert.match(body, /pricing inquiry only/)
})
test('Propone una concesión concreta sin comprometer un pedido', () => {
  assert.match(negotiate(v, t), /waive the USD 5 setup fee for 10 packs/)
  assert.match(negotiate(v, { ...t, setup: 0 }), /include shipping/)
  assert.match(negotiate(v, { ...t, setup: 0, freight: 0 }), /USD 5 per pack by 5% for 10 packs/)
  assert.match(negotiate(v, { ...t, setup: 0, freight: 0 }), /do not reserve stock or start work/)
})
