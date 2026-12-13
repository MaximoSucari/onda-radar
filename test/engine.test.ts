import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ideas, type Item, type Market, type Snapshot } from '../src/catalog.ts'
import { drafts, financials, forecast, prepare, rank, review } from '../src/engine.ts'

const today = '2026-12-13T15:00:00.000Z'
const now = Date.parse(today)
const recent = { title: 'Bikinis rayadas', url: 'https://tn.com.ar/estilo/rayas/', date: today }

function snapshot(items: Item[] = [], prices: Snapshot['prices'] = {}): Snapshot {
  return {
    feeds: [{ name: 'TN Estilo', url: 'https://tn.com.ar/estilo/', state: 'ok', items }],
    prices,
    checked: today,
    shopify: false,
    sideShift: false,
  }
}

function row(id: string, market: Market, data?: Snapshot) {
  const found = rank(market, data, [], now).find((r) => r.idea.id === id)
  assert.ok(found, `Falta ${id} en ${market}`)
  return found
}

test('La misma idea mantiene proveedores, precios y proyectos independientes por mercado', () => {
  const data = snapshot([], { 667: { value: 31.25, available: true, when: today } })
  const us = prepare(row('vichy', 'us', data), 'us')
  const ar = prepare(row('vichy', 'ar', data), 'ar')
  assert.notEqual(us.key, ar.key)
  assert.equal(us.supply.name, 'Printful')
  assert.match(ar.supply.name, /Praga/)
  assert.equal(us.model.cost, 31.25)
  assert.equal(ar.model.cost, ar.idea.ar.cost)
  assert.equal(us.model.price, 64)
  assert.equal(ar.model.price, 49000)
  assert.equal(row('argollas', 'us').parts['Origen externo'], 0)
  assert.equal(row('argollas', 'ar').parts['Origen externo'], 10)
  ar.model.sales[0] = 99
  assert.notEqual(us.model.sales[0], 99)
})

test('El ranking ordena por puntaje y evita ideas y artículos duplicados entre RSS y carga manual', () => {
  const alias = { ...recent, url: 'https://tn.com.ar/estilo/rayas?utm_source=ig#nota', source: 'Manual' }
  const rows = rank('ar', snapshot([recent, recent]), [alias], now)
  assert.equal(ideas.length, 10)
  assert.equal(rows.length, ideas.length + 1)
  assert.equal(new Set(rows.map((r) => r.idea.id)).size, rows.length)
  assert.ok(rows.every((r, i) => !i || r.score <= rows[i - 1]!.score))
  for (const r of rows)
    assert.equal(
      r.score,
      Object.values(r.parts).reduce((a, b) => a + b, 0),
    )
  const stripes = rows.find((r) => r.idea.id === 'rayas')!
  assert.equal(stripes.evidence.length, 1)
  assert.equal(stripes.parts['Fuentes distintas'], 10)
  assert.equal(stripes.parts['Señal reciente'], 10)
  assert.equal(stripes.idea.region, 'AR')
})

test('Las reglas detectan estampas en etiquetas con tildes y requieren contexto de trajes de baño', () => {
  const data = snapshot([
    { title: 'Look de verão', tags: ['BIQUÍNI', 'poá'], date: today, url: 'https://elle.com.br/moda/poa' },
    { title: 'Las camisas a rayas', date: today, url: 'https://elle.com.br/moda/camisas' },
  ])
  data.feeds[0]!.name = 'ELLE Brasil'
  const generated = rank('us', data, [], now).filter((r) => r.idea.generated)
  assert.deepEqual(
    generated.map((r) => r.idea.id),
    ['lunares'],
  )
  assert.equal(generated[0]!.idea.region, 'BR')
})

test('Una señal vieja, futura o sin fecha no genera ideas recientes ni tapa una actualización del mismo enlace', () => {
  const old = { ...recent, date: '2026-10-01' }
  for (const date of [old.date, '2027-12-13', 'fecha inválida', undefined]) {
    const rows = rank('ar', snapshot([{ ...recent, date }]), [], now)
    assert.ok(!rows.some((r) => r.idea.generated), `Se admitió una fecha no vigente (${date})`)
  }
  assert.equal(row('rayas', 'ar', snapshot([old, recent])).evidence[0]!.date, today)
})

test('Google Trends conserva búsquedas distintas aunque compartan ruta', () => {
  const query = 'https://trends.google.com/trends/explore?geo=AR-C&q='
  const data = snapshot([
    { title: 'pronóstico', url: query + 'pronostico', date: today },
    { ...recent, url: query + 'bikinis+rayadas' },
  ])
  data.feeds[0]!.name = 'Google Trends · CABA'
  assert.equal(row('rayas', 'ar', data).evidence[0]!.title, recent.title)
})

test('Un producto comparable o pendiente de cotización no aporta un costo confirmado', () => {
  for (const id of ['entera', 'argollas']) {
    const p = prepare(row(id, 'us'), 'us')
    assert.equal(p.model.cost, 0)
    const result = financials(p.model, p.supply)
    assert.equal(result.valid, false)
    assert.equal(result.breakeven, null)
    assert.equal(drafts(p).economics, null)
  }
})

test('Una base agotada queda sin costear y el mínimo en pesos nunca se transforma en unidades', () => {
  const key = row('argollas', 'ar').supply.key!
  const data = snapshot([], { [key]: { value: 16500, available: false, when: today } })
  const p = prepare(row('argollas', 'ar', data), 'ar')
  assert.equal(p.model.cost, 0)
  assert.ok(p.model.lot >= 1 && p.model.lot <= 6, `Lote sin precio de ${p.model.lot} unidades`)
  assert.equal(drafts(p).economics, null)
})

test('El margen descuenta adquisición y envío, redondea el equilibrio y respeta el mínimo del proveedor', () => {
  const { model, supply } = prepare(row('argollas', 'ar'), 'ar')
  const m = {
    ...model,
    price: 50000,
    cost: 16000,
    shipping: 4000,
    extras: 2000,
    cac: 8000,
    fixed: 81000,
    lot: 6,
  }
  const f = financials(m, supply)
  assert.equal(f.before, 28000)
  assert.equal(f.profit, 20000)
  assert.equal(f.margin, 40)
  assert.equal(f.breakeven, 5)
  assert.equal(f.lotCost, 96000)
  assert.equal(f.enough, true)
  assert.equal(financials({ ...m, lot: 5 }, supply).enough, false)
  assert.equal(financials({ ...m, cac: 28000 }, supply).breakeven, null)
  assert.equal(financials({ ...m, price: 0 }, supply).valid, false)
})

test('Los clips necesitan derechos, control de calidad, costos validados y suficientes pedidos para evaluar el CAC', () => {
  const { model, supply } = prepare(row('vichy', 'us'), 'us')
  const m = {
    ...model,
    rights: true,
    quality: true,
    validated: true,
    clips: [
      { orders: 0, spend: 20 },
      { orders: 4, spend: 12 },
    ],
  }
  for (const missing of [{ rights: false }, { quality: false }]) {
    assert.match(review({ ...m, ...missing }, supply)[0]!.result, /derechos/)
  }
  for (const missing of [{ validated: false }, { cost: 0 }]) {
    assert.match(review({ ...m, ...missing }, supply)[0]!.result, /costos/)
  }
  const clips = review(m, supply)
  assert.deepEqual(
    clips.map((c) => c.result),
    ['Datos insuficientes', 'Datos insuficientes'],
  )
  assert.deepEqual(
    clips.map((c) => c.cac),
    [null, 3],
  )
})

test('El análisis de clips usa el gasto real y reparte los costos fijos entre las dos piezas', () => {
  const { model, supply } = prepare(row('vichy', 'us'), 'us')
  const clips = review(
    {
      ...model,
      rights: true,
      quality: true,
      validated: true,
      price: 60,
      cost: 30,
      shipping: 5,
      extras: 5,
      cac: 15,
      fixed: 100,
      clips: [
        { orders: 5, spend: 50 },
        { orders: 5, spend: 40 },
      ],
    },
    supply,
  )
  assert.deepEqual(
    clips.map((c) => [c.cac, c.net]),
    [
      [10, 0],
      [8, 10],
    ],
  )
  assert.deepEqual(
    clips.map((c) => c.result),
    ['Frenar y revisar', 'Candidata a otra prueba'],
  )
})

test('La reposición pondera las semanas recientes, cuenta el stock en camino y respeta el mínimo en pesos', () => {
  const { model, supply } = prepare(row('argollas', 'ar'), 'ar')
  const m = { ...model, cost: 16500, sales: [1, 2, 3, 4], leadDays: 14, safety: 7, stock: 6, incoming: 3 }
  assert.deepEqual(forecast(m, supply), { weekly: 3, point: 9, position: 9, cover: 14, reorder: 6 })
  assert.equal(forecast({ ...m, incoming: 4 }, supply).reorder, 0)
  assert.equal(forecast({ ...m, stock: 0, incoming: 0 }, supply).reorder, 12)
  const idle = forecast({ ...m, sales: [0, 0, 0, 0] }, supply)
  assert.equal(idle.cover, null)
  assert.equal(idle.reorder, 0)
})

test('La producción bajo demanda permite probar una unidad y evita compras de reposición', () => {
  const { model, supply } = prepare(row('vichy', 'us'), 'us')
  assert.equal(model.mode, 'pod')
  assert.equal(model.lot, 1)
  const demand = forecast({ ...model, sales: [12, 15, 20, 30] }, supply)
  assert.ok(demand.weekly > 0)
  assert.equal(demand.reorder, 0)
})

test('La exportación conserva idioma, moneda, proveedor, cantidad y borradores de tienda y pauta por mercado', () => {
  for (const market of ['us', 'ar'] as const) {
    const p = prepare(row('vichy', market), market)
    p.model.lot = 17
    const out = drafts(p)
    const us = market === 'us'
    assert.equal(out.request.supplier, p.supply.name)
    assert.equal(out.request.source, p.supply.url)
    assert.match(out.request.subject, us ? /Sample and pricing/ : /Consulta de muestra/)
    assert.match(out.request.body, us ? /17 unit.*Miami/ : /17 unidad.*CABA/)
    assert.match(out.creator, us ? /Two vertical videos/ : /Dos videos verticales/)
    assert.equal(out.shopify.currency, us ? 'USD' : 'ARS')
    assert.equal(out.shopify.title, us ? p.idea.en : p.idea.title)
    assert.equal(out.shopify.price, p.model.price)
    assert.equal(out.shopify.status, 'DRAFT')
    assert.deepEqual(
      out.ads.map((a) => a.channel),
      ['TikTok', 'Instagram'],
    )
    for (const ad of out.ads) {
      assert.equal(ad.status, 'DRAFT')
      assert.match(ad.copy, us ? /Join the waitlist/ : /Sumate a la lista/)
      assert.equal(new URLSearchParams(ad.utm).get('utm_campaign'), p.key)
    }
  }
})

test('Los costos desconocidos y los datos parciales no generan ganancias ni órdenes hipotéticas en la exportación', () => {
  const plan = prepare(row('argollas', 'us'), 'us')
  plan.model.clips[0] = { orders: 5, spend: 0 }
  plan.model.incomplete = true
  const result = drafts(plan)
  assert.equal(result.review[0].net, null)
  assert.equal(result.forecast, null)
})
test('El CSV es de borrador, escapa comillas y rechaza fórmulas dentro del SKU', async () => {
  const { shopifyCSV } = await import('../src/engine.ts')
  const plan = prepare(row('vichy', 'us'), 'us')
  plan.model.sku = 'A,"67"'
  const result = shopifyCSV(plan)
  assert.match(result, /"false","draft","A,""67"""/)
  plan.model.sku = ' =6+1'
  assert.throws(() => shopifyCSV(plan), /SKU/)
})
test('La cobertura cuenta solo productos base consultados y disponibles, sin duplicar proveedores', async () => {
  const { coverage } = await import('../src/engine.ts')
  const price = { value: 30, when: today, available: true }
  const data = snapshot([], { 667: price, 272: price, 630: { ...price, available: false } })
  assert.deepEqual(coverage('us', data), { total: 10, priced: 2, suppliers: ['Printful'] })
})

test('Un mes de software asignado al piloto sube el equilibrio sin cambiar el margen por unidad', () => {
  const plan = prepare(row('vichy', 'us'), 'us')
  const f = financials(plan.model, plan.supply)
  assert.equal(f.breakeven, 18)
  const withFee = financials({ ...plan.model, overhead: 299 }, plan.supply)
  assert.equal(withFee.profit, 11.27)
  assert.equal(withFee.breakeven, 45)
})
