import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { editAssumptions, preview, scenarios, priceOptions } from '../src/assumptions.ts'
import { drafts, financials, prepareBusiness } from '../src/engine.ts'
import type { Opportunity, ResearchRun } from '../src/research.ts'

const report: ResearchRun = JSON.parse(await readFile('data/ultimo-informe.json', 'utf8'))
const project = (kind: Opportunity['kind']) => prepareBusiness({ ...report.ideas[0], kind, price: 50 })

test('Cada tipo de negocio nuevo abre con sugerencias sin alterar el proyecto', () => {
  for (const kind of ['Producto', 'Servicio', 'Software'] as const) {
    const p = project(kind)
    const saved = structuredClone(p.model)
    const { model, scenario, values } = preview(p)
    assert.equal(scenario, 'Base')
    assert.deepEqual(p.model, saved)
    assert.equal(model.price, 50)
    assert.equal(model.fixed, 200)
    assert.equal(model.cost, { Producto: 16, Servicio: 21, Software: 6.5 }[kind])
    assert.ok(financials(model, p.supply).valid)
    assert.equal(model.validated, false)
    assert.equal(model.sales, p.model.sales)
    assert.equal(drafts({ ...p, model }).forecast, null)
    if (kind === 'Producto') {
      assert.deepEqual(
        [model.stock, model.incoming, model.lot, model.leadDays, model.safety],
        [0, 0, 12, 14, 4],
      )
      assert.equal(values.capacity, undefined)
    } else {
      assert.equal(values.shipping, undefined)
      assert.equal(values.lot, undefined)
      assert.equal(drafts({ ...p, model }).offer?.weeklyCapacity, kind === 'Software' ? 25 : 8)
    }
  }
})

test('El precio recalcula solo las sugerencias y el margen aumenta al cambiar de escenario', () => {
  for (const kind of ['Producto', 'Servicio', 'Software'] as const) {
    const p = project(kind)
    const profits = scenarios.map((s) => {
      p.model = editAssumptions(p.model, s, { price: 100 })
      return financials(preview(p).model, p.supply).profit
    })
    assert.ok(profits[0] < profits[1] && profits[1] < profits[2])
    assert.equal(preview(p).model.cac, 12)
    assert.equal(p.model.cac, 0)
  }
})

test('Conserva costos ingresados, incluso el envío gratuito, y deshace la simulación sin perder cambios', () => {
  const p = project('Producto')
  p.model = editAssumptions(p.model, 'Base', { shipping: 0, cost: 17, lot: 1 })
  p.model = JSON.parse(JSON.stringify(p.model))
  p.model = editAssumptions(p.model, 'Optimista')
  const { values, model } = preview(p)
  assert.deepEqual([model.cost, model.shipping, model.lot, model.leadDays], [17, 0, 1, 7])
  assert.equal(values.shipping, undefined)
  assert.equal(values.lot, undefined)
  p.model = editAssumptions(p.model, null)
  const own = preview(p)
  assert.equal(own.scenario, null)
  assert.deepEqual(own.values, {})
  assert.deepEqual([own.model.cost, own.model.shipping, own.model.lot, own.model.leadDays], [17, 0, 1, 0])
})

test('No se inventan pedidos y la simulación conserva el stock y los datos importados', () => {
  const p = project('Producto')
  p.model = {
    ...p.model,
    reported: 'Ventas de Shopify',
    sales: [0, 1, 4, 2],
    stock: 12,
    incoming: 5,
    incomplete: false,
    leadDays: 8,
  }
  assert.equal(preview(p).scenario, null)
  for (const s of scenarios) {
    p.model = editAssumptions(p.model, s)
    const { model } = preview(p)
    for (const key of [
      'stock',
      'sales',
      'incoming',
      'incomplete',
      'reported',
      'leadDays',
      'sku',
      'clips',
    ] as const)
      assert.deepEqual(model[key], p.model[key])
  }
})

test('Una cotización y la operación validada tienen prioridad sobre las estimaciones', () => {
  const p = project('Producto')
  Object.assign(p.model, { cost: 14.5, validated: true })
  assert.equal(preview(p).scenario, null)
  p.model = editAssumptions(p.model, 'Optimista')
  const { model, values } = preview(p)
  assert.deepEqual([model.cost, model.lot, model.leadDays, model.shipping], [14.5, 1, 0, 0])
  assert.equal(values.cost, undefined)
  assert.equal(values.lot, undefined)
  const op = project('Servicio')
  op.model = editAssumptions(op.model, 'Base', { cost: 65, capacity: 3, validated: true })
  assert.equal(preview(op).model.capacity, 3)
  assert.equal(preview(op).model.cost, 65)
  assert.ok(financials(preview(op).model, op.supply).profit < 0)
})

test('La modalidad bajo demanda omite lote sugerido y reserva', () => {
  const p = project('Producto')
  p.model = editAssumptions(p.model, 'Conservador', { mode: 'pod' })
  const { values, model } = preview(p)
  assert.equal(values.safety, undefined)
  assert.equal(values.lot, undefined)
  assert.equal(model.lot, 1)
})

test('Los atajos de la oferta calculan alternativas de precio en centavos', () => {
  assert.deepEqual(priceOptions(50), [40, 50, 60])
  assert.deepEqual(priceOptions(19.99), [15.99, 19.99, 23.99])
  assert.deepEqual(priceOptions(0.01), [0.01])
})
