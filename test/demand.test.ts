import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cents, flagship, makePlan, outcome, type PilotOrder } from '../src/commerce.ts'
import { assumptions, type Vendor } from '../src/supply.ts'
import type { ResearchRun } from '../src/research.ts'
import { storeCopy } from '../src/store-copy.ts'
import { mediumLabel, orderAttribution, projectDemand } from '../src/demand.ts'

const { ideas }: ResearchRun = JSON.parse(readFileSync('data/ultimo-informe.json', 'utf8'))
const idea = ideas.find((o) => o.id === flagship)!
const catalog: Vendor[] = JSON.parse(readFileSync('data/supply/' + flagship + '.json', 'utf8'))
const inputs = assumptions(idea, 200)
const plan = makePlan(
  idea,
  inputs,
  {
    channel: 'tiktok',
    creators: 2,
    fee: 100,
    hook: idea.hook,
    listing: storeCopy(idea),
  },
  { vendor: catalog.find((v) => v.vendor === '4AllPromos')! },
)

test('UGC y Ads separan impresiones, clics, pedidos, CAC combinado y retorno de la pauta', () => {
  const f = projectDemand(plan)
  assert.equal(f.scenario, 'test')
  assert.equal(f.production, 200)
  assert.equal(f.spend, 180)
  assert.equal(f.organicImpressions, 10000)
  assert.equal(f.paidImpressions, 30000)
  assert.equal(f.organicClicks, 200)
  assert.equal(f.paidClicks, 750)
  assert.equal(f.clicks, 950)
  assert.equal(f.organicOrders, 8)
  assert.equal(f.paidOrders, 30)
  assert.equal(f.orders, 38)
  assert.equal(f.gross, 912)
  assert.equal(f.paidRevenue, 720)
  assert.equal(f.cpc, 0.24)
  assert.equal(f.blendedCac, 10)
  assert.equal(f.roas, 4)
})

test('La proyección reemplaza adquisición por pauta, descuenta la producción una sola vez y conserva el plan', () => {
  const before = structuredClone(plan)
  const f = projectDemand(plan)
  assert.equal(f.profit, 85.08)
  assert.equal(f.profit, cents(outcome({ ...plan, variable: 8.52 }, f.orders).profit - f.spend))
  assert.equal(projectDemand({ ...plan, fee: 125 }).profit, 35.08)
  assert.equal(projectDemand({ ...plan, cac: undefined }).profit, null)
  assert.equal(projectDemand({ ...plan, cac: 0, variable: 8.52 }).profit, f.profit)
  assert.deepEqual(plan, before)
})

test('Solo UGC conserva producción sin pauta, duplicar anuncios mantiene el tráfico orgánico', () => {
  const organic = projectDemand({ ...plan, demand: 'ugc' })
  assert.equal(organic.spend, 0)
  assert.equal(organic.orders, 8)
  assert.equal(organic.blendedCac, 25)
  assert.equal(organic.roas, null)
  assert.equal(organic.cpc, null)
  assert.equal(organic.profit, -144.72)
  const scale = projectDemand({ ...plan, demand: 'scale' })
  assert.equal(scale.spend, 360)
  assert.equal(scale.organicOrders, organic.orders)
  assert.equal(scale.orders, 68)
  assert.equal(scale.profit, 314.88)
})

test('Stock y cupos limitan ventas y ROAS, y el presupuesto completo se contabiliza aunque se agoten', () => {
  for (const minLot of [0, 1]) {
    const f = projectDemand({ ...plan, minLot, units: 10 })
    assert.equal(f.unmet, 28)
    assert.equal(f.organicOrders, 8)
    assert.equal(f.paidOrders, 2)
    assert.equal(f.orders, 10)
    assert.equal(f.gross, 240)
    assert.equal(f.roas, 0.27)
    assert.equal(f.blendedCac, 38)
  }
  const soldOut = projectDemand({ ...plan, units: 0 })
  assert.equal(soldOut.gross, 0)
  assert.equal(soldOut.blendedCac, null)
  assert.equal(soldOut.roas, 0)
  assert.equal(soldOut.spend, 180)
})

test('Sin piezas no hay pauta ni ventas proyectadas, y explorar el rendimiento no modifica el escenario', () => {
  const none = projectDemand({ ...plan, creators: 0, demand: 'scale' })
  assert.equal(none.spend, 0)
  assert.equal(none.totalSpend, 0)
  assert.equal(none.orders, 0)
  assert.equal(none.blendedCac, null)
  const f = projectDemand(plan)
  assert.equal(projectDemand(plan, 'low').orders, 11)
  assert.equal(projectDemand(plan, 'low').cpc, 0.4)
  assert.equal(projectDemand(plan, 'high').orders, 90)
  assert.deepEqual(projectDemand(plan), f)
})

test('Cada pedido de prueba cuenta una vez con su total, separando históricos sin medio y tráfico directo', () => {
  const order: PilotOrder = { key: 'a', number: 1, date: '2026-12-13', qty: 2, channel: 'tiktok', total: 48 }
  const sample: PilotOrder[] = [
    order,
    { ...order, key: 'b', number: 2, medium: 'ugc' },
    { ...order, key: 'c', number: 3, qty: 1, total: 24, medium: 'paid_social' },
    { ...order, key: 'd', number: 4, channel: 'direct' },
  ]
  assert.deepEqual(sample.map(mediumLabel), ['Sin medio', 'UGC orgánico', 'Ads', 'Directo'])
  assert.deepEqual(orderAttribution(sample), {
    unknown: { count: 1, revenue: 48 },
    ugc: { count: 1, revenue: 48 },
    paid_social: { count: 1, revenue: 24 },
    direct: { count: 1, revenue: 48 },
  })
  assert.equal(orderAttribution([]).paid_social.count, 0)
})
