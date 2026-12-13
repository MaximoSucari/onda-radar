import { test } from 'node:test'
import assert from 'node:assert/strict'
import { drafts, financials, forecast, prepareBusiness, review, shopifyCSV } from '../src/engine.ts'
import type { Opportunity } from '../src/research.ts'

const example: Opportunity = {
  id: 'gardens',
  title: 'Kit de riego para balcones',
  sector: 'Jardinería',
  kind: 'Producto',
  customer: 'Personas con jardines pequeños',
  problem: 'Las plantas se secan durante las vacaciones.',
  offer: 'Un kit de riego por goteo.',
  rationale: 'Permite salir de viaje con las plantas atendidas.',
  price: 49,
  pricing: 'Precio de prueba por kit',
  pilot: 'Probar en cinco balcones durante una semana.',
  risk: 'Chequear la presión mínima.',
  en: 'Balcony watering kit',
  hook: 'Who waters your plants when you travel?',
  sourcing: 'balcony drip irrigation kits',
  evidence: [
    {
      id: 'a',
      title: 'Drip irrigation',
      source: 'Garden',
      channel: 'RSS',
      url: 'https://example.org/garden',
      date: '2026-12-10',
      sector: 'Jardinería',
    },
  ],
}

test('Cada negocio conserva la evidencia, el público y el piloto del mercado estadounidense', () => {
  for (const kind of ['Producto', 'Servicio', 'Software'] as const) {
    const o = { ...example, kind }
    const p = prepareBusiness(o)
    const packet = drafts(p)
    assert.equal(p.market, 'us')
    assert.equal(p.key, 'us-' + o.id)
    assert.equal(p.idea.origin, 'Estados Unidos')
    assert.equal(p.idea.category, o.sector)
    assert.deepEqual(p.idea.business, o)
    assert.equal(p.evidence[0]?.from, 'rss')
    assert.equal(packet.experiment.source, o.evidence[0]!.url)
    assert.equal(packet.experiment.hypothesis, o.pilot)
    assert.equal(p.model.price, o.price)
    assert.equal(p.supply.match, 'quote')
    assert.equal(p.supply.cost, undefined)
    assert.equal(p.model.cost, 0)
    assert.equal(packet.economics, null)
    assert.equal(packet.forecast, null)
    assert.equal(packet.ads[0]?.copy.startsWith(o.hook), true)
    assert.ok(packet.ads.every((ad) => ad.status === 'DRAFT'))
    assert.doesNotMatch(
      JSON.stringify({ p, packet }),
      /bikini|Argentina|Miami|Buenos Aires|playa|swimwear|artwork/i,
    )
  }
})

test('Producto prepara una búsqueda mayorista sin enviar mensajes y mantiene la ficha en borrador', () => {
  const p = prepareBusiness(example)
  const url = new URL(p.supply.url)
  assert.equal(url.protocol, 'https:')
  assert.equal(url.searchParams.get('gl'), 'us')
  assert.match(url.searchParams.get('q')!, /balcony drip irrigation kits.*wholesale/i)
  assert.equal(p.model.mode, 'stock')
  assert.deepEqual(p.model.sales, [0, 0, 0, 0])
  p.model.lot = 15
  const packet = drafts(p)
  assert.match(packet.request.body, /15 units/)
  assert.equal(packet.shopify.currency, 'USD')
  assert.equal(packet.shopify.title, example.en)
  assert.match(shopifyCSV(p), /"false","draft"/)
  assert.equal(packet.offer, undefined)
})

test('Servicio y software estiman capacidad y costos sin proponer reposición ni exportar a Shopify', () => {
  for (const kind of ['Servicio', 'Software'] as const) {
    const software = kind === 'Software'
    const p = prepareBusiness({
      ...example,
      kind,
      en: software ? 'Garden planner' : 'Plant watering visit',
      sourcing: software ? 'weather API' : 'plant care partners',
      evidence: [],
    })
    assert.equal(p.model.mode, 'operation')
    assert.equal(p.model.sku, '')
    assert.equal(drafts(p).offer?.weeklyCapacity, null)
    Object.assign(p.model, {
      cost: 20,
      capacity: 12,
      extras: 3,
      cac: 1,
      quality: true,
      rights: true,
      incomplete: false,
      sales: [10, 20, 30, 40],
    })
    const packet = drafts(p)
    assert.equal(packet.offer?.weeklyCapacity, 12)
    assert.equal(packet.offer?.currency, 'USD')
    assert.equal(packet.offer?.status, 'DRAFT')
    assert.match(packet.offer!.callToAction, software ? /demo/ : /pilot session/)
    assert.match(packet.request.body, software ? /sandbox/ : /hourly rates/)
    assert.match(packet.creator, software ? /fictional data/ : /booking/)
    assert.equal(packet.forecast, null)
    assert.equal(forecast(p.model, p.supply).reorder, 0)
    assert.equal(financials(p.model, p.supply).profit, 25)
    assert.match(review(p.model, p.supply)[0]!.result, /operación/)
    assert.throws(() => shopifyCSV(p), /oferta/)
  }
})
