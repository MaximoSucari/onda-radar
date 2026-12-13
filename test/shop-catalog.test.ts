import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { searchShop } from '../server/shop-catalog.ts'

const variant = {
  seller: { name: 'Paper Co', url: 'https://example.com' },
  availability: { available: true },
  price: { amount: 1399, currency: 'USD' },
  list_price: { amount: 2299, currency: 'USD' },
  url: 'https://example.com/products/board?variant=1&shclid=a%20b&shcgid=2',
  checkout_url: 'https://example.com/buy/123',
}
const product = { title: 'Planner', variants: [variant] }

function mockCatalog(t: TestContext, products: unknown[]) {
  return t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ jsonrpc: '2.0', id: 1, result: { structuredContent: { products } } }),
  )
}

test('Consulta anónima de solo lectura, con origen en EE. UU. y entrega en Miami', async (t) => {
  const fetch = mockCatalog(t, [product])
  const rows = await searchShop('  family planner  ')
  assert.deepEqual(rows, [{ title: 'Planner', seller: 'Paper Co', url: variant.url, price: 13.99 }])
  assert.equal(fetch.mock.callCount(), 1)
  const [endpoint, init] = fetch.mock.calls[0].arguments
  assert.equal(endpoint, 'https://catalog.shopify.com/api/ucp/mcp')
  assert.equal(init?.method, 'POST')
  assert.equal(init?.redirect, 'error')
  assert.equal(init?.credentials, 'omit')
  assert.equal(init?.cache, 'no-store')
  assert.ok(init?.signal instanceof AbortSignal)
  assert.deepEqual([...new Headers(init?.headers).keys()].sort(), ['accept', 'content-type'])
  const request = JSON.parse(String(init?.body))
  assert.equal(request.method, 'tools/call')
  assert.equal(request.params.name, 'search_catalog')
  const { catalog, meta } = request.params.arguments
  assert.equal(new URL(meta['ucp-agent'].profile).origin, 'https://shopify.dev')
  assert.equal(catalog.query, 'family planner')
  assert.equal(catalog.context.currency, 'USD')
  assert.deepEqual(catalog.filters, {
    ships_from: [{ country: 'US' }],
    ships_to: { country: 'US', region: 'FL', postal_code: '33101' },
    available: true,
  })
  assert.equal(catalog.pagination.limit, 4)
})

test('Preserva la ventana de entrega local si existe y omite fechas ausentes, vencidas o invertidas', async (t) => {
  const dates = [
    ['2099-02-17', '2099-02-19'],
    ['2000-02-05', '2000-02-06'],
    ['2099-02-20', '2099-02-01'],
    ['2099-02-10', undefined],
  ]
  mockCatalog(
    t,
    dates.map(([start, end], i) => {
      const options = [
        {
          earliest_fulfillment_time: start + 'T00:00:00-05:00',
          latest_fulfillment_time: end && end + 'T23:59:59-05:00',
        },
      ]
      const fulfillment = { methods: [{ type: 'shipping', options }] }
      return { ...product, variants: [{ ...variant, url: variant.url + i, fulfillment }] }
    }),
  )
  const rows = await searchShop('planner')
  assert.equal(rows.length, 4)
  assert.match(rows[0].delivery ?? '', /17.*19.*2099/)
  assert.ok(rows.slice(1).every((row) => row.delivery === undefined))
})

test('No devuelve enlaces inseguros, de pago, incompletos o duplicados ni variantes agotadas', async (t) => {
  const urls = [
    'http://example.com',
    'file:///tmp/a',
    'javascript:void(0)',
    'https://localhost/',
    'https://127.0.0.1/',
    'https://[::1]/',
    'https://example.com:8080/',
    'https://user:pass@example.com/',
    'https://foo.internal/',
    variant.checkout_url,
    undefined,
  ]
  mockCatalog(t, [
    ...urls.map((url) => ({ ...product, variants: [{ ...variant, url }] })),
    { ...product, variants: [{ ...variant, seller: {} }] },
    { ...product, variants: [{ ...variant, availability: { available: false } }] },
    { ...product, variants: [null, variant] },
    product,
  ])
  assert.deepEqual(await searchShop('planner'), [
    { title: 'Planner', seller: 'Paper Co', url: variant.url, price: 13.99 },
  ])
})

test('Se limita a cuatro productos y solo convierte centavos explícitos en USD', async (t) => {
  const prices = [
    { currency: 'CAD', amount: 2000 },
    { currency: 'USD', amount: 19.9 },
    undefined,
    { currency: 'USD', amount: 101 },
    { currency: 'USD', amount: 102 },
  ]
  mockCatalog(
    t,
    prices.map((price, i) => ({
      ...product,
      variants: [{ ...variant, url: variant.url + i, price }],
    })),
  )
  assert.deepEqual(
    (await searchShop('planner')).map((row) => row.price),
    [null, null, null, 1.01],
  )
})

test('Distingue una búsqueda vacía de una caída de HTTP, MCP o UCP y no reintenta', async (t) => {
  const fetch = mockCatalog(t, [])
  await assert.rejects(searchShop('  '))
  assert.equal(fetch.mock.callCount(), 0)
  assert.deepEqual(await searchShop('planner'), [])
  const errors = [
    new Response(null, { status: 429 }),
    Response.json({ error: { code: -32600 } }),
    Response.json({ result: { isError: true } }),
    Response.json({ result: { structuredContent: { products: [], messages: [{ severity: 'error' }] } } }),
    Response.json({ result: {} }),
    new Response('bad json'),
  ]
  for (const error of errors) {
    fetch.mock.mockImplementationOnce(async () => error)
    await assert.rejects(searchShop('planner'))
  }
  assert.equal(fetch.mock.callCount(), 1 + errors.length)
})

test('Solo una idea de producto habilita búsqueda de muestras y el texto sale del informe', async () => {
  const { samples } = await import('../server/samples.ts')
  const queries: string[] = []
  const shop = async (q: string) => {
    queries.push(q)
    return []
  }
  assert.equal(await samples('../bad', shop), undefined)
  assert.equal(await samples('85199446ca18', shop), undefined)
  const listing = await samples('8bad003c3674', shop)
  assert.equal(listing?.query, 'magnetic dry erase board')
  assert.deepEqual(queries, ['magnetic dry erase board'])
})
