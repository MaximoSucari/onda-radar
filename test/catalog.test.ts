import assert from 'node:assert/strict'
import { test } from 'node:test'
import { prices } from '../server/catalog.ts'
import { praga, proverbio } from '../src/catalog.ts'

const base = 'https://api.printful.com/products/'
const pragaKey = 'bikini-triana-cuadrille-amarillo-1aknl'
const proKey = 'art-60002-b601q'
const proOrigin = new URL(proverbio).origin
const variant = (price: unknown, name: string, region = 'US', status = 'in_stock') => ({
  name,
  price,
  in_stock: true,
  availability_status: [{ region, status }],
})
const product = (id: number, variants: unknown[]) =>
  Response.json({ code: 200, result: { product: { id, currency: 'USD' }, variants } })
const script = (url: string, price: unknown, availability = 'InStock', priceCurrency = 'ARS') =>
  `<script type="application/ld+json">${JSON.stringify({
    '@type': 'Product',
    offers: { url, price, priceCurrency, availability: 'https://schema.org/' + availability },
  })}</script>`

test('Consulta una sola vez cada fuente en paralelo y calcula precios por variantes disponibles en EE. UU.', async (t) => {
  const requests: string[] = []
  let safe = true
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push(url)
    safe &&= init.redirect === 'error' && !!init.signal && (init.method ?? 'GET') === 'GET'
    if (!url.startsWith(base)) return new Response('')
    const id = Number(url.slice(base.length))
    if (id === 667)
      return product(id, [
        variant('38.04', '6XL'),
        variant('28.04', 'XS'),
        variant(22, 'S', 'EU'),
        variant('1.00', 'L', 'US', 'out_of_stock'),
        variant('invalid', 'M'),
        variant(null, 'XL'),
      ])
    if (id === 468) return product(id, [variant('36.36', 'White', 'US', 'out_of_stock')])
    return product(id, [variant('8', 'M', 'EU')])
  })
  const running = prices()
  assert.deepEqual(
    requests.sort(),
    [praga, proverbio, ...[272, 274, 468, 630, 654, 667].map((id) => base + id)].sort(),
  )
  assert.equal(safe, true)
  const result = await running
  assert.deepEqual(Object.keys(result).sort(), ['468', '667'])
  const { when, ...range } = result['667']
  assert.ok(Number.isFinite(Date.parse(when)))
  assert.deepEqual(range, { value: 28.04, max: 38.04, variant: 'XS', count: 2, available: true })
  assert.equal(result['468'].available, false)
  assert.equal(result['468'].count, 0)
})

test('Lee únicamente ofertas en ARS de los productos y dominios esperados', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === praga)
      return new Response(
        [
          "<script type='application/ld+json'>broken</script>",
          script('/productos/' + pragaKey + '/?ref=home', '17990'),
          script(praga + 'productos/otro-articulo/', '99'),
          script(proOrigin + '/productos/' + proKey + '/', '1'),
          script(praga + 'productos/' + pragaKey, '10.30', 'InStock', 'USD'),
          script(praga + 'productos/' + pragaKey, 0),
        ].join(''),
      )
    if (url === proverbio) return new Response(script('/productos/' + proKey, 13750, 'OutOfStock'))
    throw new Error('offline')
  })
  const result = await prices()
  assert.deepEqual(Object.keys(result).sort(), [proKey, pragaKey])
  assert.equal(result[pragaKey].value, 17990)
  assert.equal(result[pragaKey].available, true)
  assert.equal(result[proKey].value, 13750)
  assert.equal(result[proKey].available, false)
  assert.equal(result[proKey].count, undefined)
})

test('Omite errores HTTP, productos cruzados y precios faltantes sin mezclar las fuentes', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === praga) return new Response(script('/productos/' + pragaKey, 1), { status: 503 })
    if (url === proverbio) return new Response(script('/productos/' + proKey, ''))
    if (url === base + '272') return product(272, [variant('25.96', 'L')])
    if (url === base + '274') return product(667, [variant('10', 'XL')])
    if (url === base + '468') return product(468, [variant('sin precio', 'S')])
    return new Response('{"error":')
  })
  const result = await prices()
  assert.deepEqual(Object.keys(result), ['272'])
  assert.equal(result['272'].value, 25.96)
})
