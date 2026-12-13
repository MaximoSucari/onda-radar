import assert from 'node:assert/strict'
import { test } from 'node:test'
import { preview } from '../src/assumptions.ts'
import { prepareBusiness } from '../src/engine.ts'
import type { Opportunity } from '../src/research.ts'
import { adopt, assumptions, compare, estimate, type Inputs, type Vendor } from '../src/supply.ts'

const idea: Opportunity = {
  id: '0123456789ab',
  kind: 'Producto',
  title: 'Bandejas de proyecto',
  sector: 'Hogar',
  customer: 'Artesanos',
  problem: 'Proyectos inconclusos',
  offer: 'Tres bandejas por juego',
  rationale: 'Separar proyectos',
  pricing: 'Por juego',
  price: 40,
  pilot: 'Tres ventas',
  risk: 'Costo de envío',
  en: 'Project trays',
  hook: 'Keep projects separate',
  sourcing: 'Craft trays',
  evidence: [],
}
const vendor: Vendor = {
  vendor: 'Tray Co',
  item: 'Caja de seis bandejas',
  url: 'https://example.org/trays',
  us: 'Austin, TX',
  basis: 'component',
  pack: 6,
  perSale: 3,
  minimum: 3,
  tiers: [{ from: 1, price: 10 }],
  setup: 12,
  freight: 6,
  lead: '5 días hábiles de producción',
  stage: 'production',
  daysMin: 5,
  daysMax: 5,
  note: 'Falta el embalaje',
  sources: [],
  checked: '2026-12-13',
}
const inputs: Inputs = {
  sales: 3,
  price: 40,
  extra: 3,
  shipping: 4,
  processing: 1,
  cac: 2,
  production: 20,
  overhead: 4,
  freight: 25,
  setup: 25,
}

test('Los supuestos respetan precio, campaña y modalidad de cada negocio', () => {
  for (const kind of ['Producto', 'Servicio', 'Software'] as const) {
    const a = assumptions({ ...idea, kind }, 175)
    assert.equal(a.price, 40)
    assert.equal(a.production, 175)
    assert.equal(a.sales, { Producto: 100, Servicio: 10, Software: 25 }[kind])
    if (kind !== 'Producto') assert.deepEqual([a.shipping, a.freight, a.setup], [0, 0, 0])
  }
})

test('El mínimo es en paquetes y la caja descuenta todo el pedido, incluso el stock que queda', () => {
  const r = estimate(vendor, inputs)
  assert.ok(r)
  assert.deepEqual([r.packages, r.quantity, r.capacity], [3, 18, 6])
  assert.deepEqual([r.subtotal, r.purchase, r.revenue, r.outlay, r.cash], [30, 48, 120, 102, 18])
  // Se consumen nueve de las 18 piezas. El flete integra el inventario y la preparación se carga completa.
  assert.deepEqual([r.inventory, r.stockCost, r.fixed, r.variable], [18, 6, 36, 10])
  assert.deepEqual([r.profit, r.margin, r.perSale, r.breakeven], [36, 30, 24, 3])
})

test('Redondea paquetes hacia arriba y solo cuenta juegos completos en la capacidad', () => {
  const r = estimate({ ...vendor, pack: 5, minimum: null }, inputs)
  assert.ok(r)
  assert.deepEqual([r.packages, r.quantity, r.capacity], [2, 10, 3])
  assert.equal(r.inventory, 2.6)
  const first = estimate({ ...vendor, tiers: [{ from: 5, price: 7 }] }, inputs)
  assert.equal(first?.packages, 5)
})

test('Sube de escala solo si baja el desembolso total y aplica el precio al cruzar el umbral', () => {
  const tiers = [
    { from: 1, price: 10 },
    { from: 5, price: 7 },
    { from: 10, price: 6 },
  ]
  for (const [sales, packages, rate] of [
    [6, 3, 10],
    [7, 5, 7],
    [10, 5, 7],
    [20, 10, 6],
  ]) {
    const r = estimate({ ...vendor, tiers }, { ...inputs, sales })
    assert.deepEqual([r?.packages, r?.rate], [packages, rate])
  }
})

test('El producto terminado evita duplicar insumos y los cargos de cero prevalecen sobre los supuestos', () => {
  const r = estimate({ ...vendor, basis: 'finished', setup: 0, freight: 0 }, inputs)
  assert.ok(r)
  assert.deepEqual([r.extra, r.variable, r.purchase], [0, 7, 30])
  const incomplete = estimate({ ...vendor, setup: null, freight: null }, inputs)
  assert.equal(incomplete?.purchase, 80)
})

test('Imputa la licencia mensual o el equipo una sola vez sin inventar stock', () => {
  for (const basis of ['monthly', 'once'] as const) {
    const plan = { ...vendor, basis, pack: 1, perSale: 1, minimum: 1, freight: 0, setup: 0 }
    const r = estimate(plan, inputs)
    assert.ok(r)
    assert.deepEqual([r.packages, r.purchase, r.fixed, r.variable], [1, 10, 34, 10])
    assert.deepEqual([r.capacity, r.stockCost, r.inventory], [null, 0, 0])
    assert.deepEqual([r.profit, r.cash, r.breakeven], [56, 56, 2])
    const project = adopt({ ...idea, kind: 'Servicio' }, plan, inputs)
    assert.deepEqual([project.model.cost, project.model.overhead, project.model.lot], [3, 14, 1])
  }
})

test('El punto de equilibrio usa centavos y no promete recuperar un pedido con ventas imposibles', () => {
  assert.equal(estimate(vendor, { ...inputs, price: 10 })?.breakeven, null)
  assert.equal(estimate(vendor, { ...inputs, price: 21 })?.breakeven, null)
  assert.equal(estimate(vendor, { ...inputs, price: 22 })?.breakeven, 6)
  const fractional = { ...inputs, production: 20.06, price: 22.01 }
  assert.equal(estimate(vendor, fractional)?.breakeven, 6)
})

test('Distingue una tarifa gratuita de una faltante y rechaza entradas inválidas', () => {
  const free = { ...vendor, basis: 'monthly' as const, pack: 1, perSale: 1, minimum: 1, setup: 0, freight: 0 }
  assert.equal(estimate({ ...free, tiers: [{ from: 1, price: 0 }] }, inputs)?.purchase, 0)
  assert.equal(estimate({ ...vendor, tiers: [] }, inputs), null)
  for (const invalid of [
    { sales: 0 },
    { sales: 1.5 },
    { price: 0 },
    { extra: -1 },
    { cac: NaN },
    { overhead: Infinity },
  ]) {
    assert.equal(estimate(vendor, { ...inputs, ...invalid }), null)
  }
})

test('Compara primero la caja, desempata por resultado y deja al final las ofertas sin tarifa', () => {
  const missing = { ...vendor, tiers: [] }
  const moreStock = { ...vendor, minimum: 6, tiers: [{ from: 6, price: 5 }] }
  const cheaper = { ...vendor, minimum: 2 }
  const list = [missing, vendor, moreStock, cheaper]
  assert.deepEqual(
    compare(list, inputs).map(({ v }) => v),
    [cheaper, moreStock, vendor, missing],
  )
  assert.equal(list[0], missing)
})

test('Adoptar conserva ventas e inventario reales y traslada costos sin confirmar la operación', () => {
  const p = prepareBusiness(idea)
  Object.assign(p.model, { stock: 8, incoming: 2, sales: [1, 3, 4], leadDays: 12 })
  const project = adopt(idea, vendor, inputs, p)
  const { model } = preview(project)
  assert.deepEqual([project.supply.name, project.supply.url], [vendor.vendor, vendor.url])
  assert.deepEqual(
    [model.cost, model.lot, model.fixed, model.overhead, model.validated],
    [9, 6, 20, 16, false],
  )
  assert.deepEqual([model.stock, model.incoming, model.sales, model.leadDays], [8, 2, [1, 3, 4], 12])
  assert.equal(p.model.cost, 0)
})

test('No reemplaza un proyecto validado, una idea distinta o los datos ante una tarifa ausente', () => {
  const p = prepareBusiness(idea)
  assert.equal(adopt(idea, { ...vendor, tiers: [] }, inputs, p), p)
  assert.equal(adopt({ ...idea, id: 'otra' }, vendor, inputs, p), p)
  p.model.validated = true
  assert.equal(adopt(idea, vendor, inputs, p), p)
})

test('Un mínimo en USD no se interpreta como unidades y se respeta tras un cambio de escala', () => {
  const product = {
    ...vendor,
    tiers: [
      { from: 1, price: 12 },
      { from: 10, price: 8 },
    ],
    minimumUsd: 110,
  }
  const r = estimate(product, inputs)
  assert.equal(r?.packages, 14)
  assert.equal(r?.subtotal, 112)
  assert.equal(estimate({ ...product, tiers: [] }, inputs), null)
})
