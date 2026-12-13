import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { shopify } from '../server/shopify.ts'

const sku = 'PLAYA-M'
const variant = { sku, inventoryQuantity: 12, inventoryItem: { tracked: true } }
const page = (nodes: unknown[], endCursor?: string) => ({
  nodes,
  pageInfo: { hasNextPage: !!endCursor, endCursor },
})
const inventory = (variants = [variant]) => ({
  data: { shop: { ianaTimezone: 'America/Argentina/Buenos_Aires' }, productVariants: page(variants) },
})
const order = (createdAt: string, currentQuantity: number) => ({
  createdAt,
  cancelledAt: null,
  test: false,
  displayFinancialStatus: 'PAID',
  lineItems: page([
    { sku, currentQuantity },
    { sku: 'PLAYA-L', currentQuantity: 20 },
  ]),
})

function prepare(t: TestContext, ...replies: unknown[]) {
  const { SHOPIFY_STORE, SHOPIFY_ADMIN_TOKEN } = process.env
  process.env.SHOPIFY_STORE = 'tienda-test.myshopify.com'
  process.env.SHOPIFY_ADMIN_TOKEN = 'secret-test'
  t.after(() => {
    if (SHOPIFY_STORE === undefined) delete process.env.SHOPIFY_STORE
    else process.env.SHOPIFY_STORE = SHOPIFY_STORE
    if (SHOPIFY_ADMIN_TOKEN === undefined) delete process.env.SHOPIFY_ADMIN_TOKEN
    else process.env.SHOPIFY_ADMIN_TOKEN = SHOPIFY_ADMIN_TOKEN
  })
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-13T16:30:00Z') })
  const calls: { query: string; variables: Record<string, string | null> }[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://tienda-test.myshopify.com/admin/api/2026-10/graphql.json')
    assert.equal(init.redirect, 'error')
    assert.equal(new Headers(init.headers).get('X-Shopify-Access-Token'), 'secret-test')
    const parsed = JSON.parse(String(init.body))
    assert.match(parsed.query, /^query /)
    assert.doesNotMatch(parsed.query, /mutation|email|address/i)
    calls.push(parsed)
    return Response.json(replies.shift())
  })
  return calls
}

test('Shopify omite llamadas sin token o con un dominio externo', async (t) => {
  const calls = prepare(t)
  delete process.env.SHOPIFY_ADMIN_TOKEN
  assert.deepEqual(await shopify(sku), { configured: false, found: false })
  process.env.SHOPIFY_ADMIN_TOKEN = 'secret-test'
  process.env.SHOPIFY_STORE = 'tienda-test.myshopify.com.example.org'
  await assert.rejects(shopify(sku), /SHOPIFY_STORE/)
  assert.equal(calls.length, 0)
})

test('Shopify cuenta unidades pagadas de 28 días locales completos sin mezclar talles', async (t) => {
  const calls = prepare(
    t,
    inventory(),
    {
      data: {
        orders: page(
          [
            order('2026-11-15T02:59:59Z', 90), // 14 de noviembre en la tienda
            order('2026-11-15T03:00:00Z', 1),
            { ...order('2026-11-22T03:00:00Z', 2), displayFinancialStatus: 'PARTIALLY_REFUNDED' },
            { ...order('2026-11-23T12:00:00Z', 50), displayFinancialStatus: 'PENDING' },
            { ...order('2026-11-24T12:00:00Z', 60), cancelledAt: '2026-11-25T12:00:00Z' },
          ],
          'next',
        ),
      },
    },
    {
      data: {
        orders: page([
          order('2026-11-29T03:00:00Z', 3),
          { ...order('2026-12-01T03:00:00Z', 70), test: true },
          order('2026-12-13T02:59:59Z', 4),
          order('2026-12-13T03:00:00Z', 80), // día en curso
        ]),
      },
    },
  )
  assert.deepEqual(await shopify(sku), {
    configured: true,
    found: true,
    stock: 12,
    unitsByWeek: [1, 2, 3, 4],
  })
  assert.equal(calls[0]?.variables.filter, 'sku:"PLAYA-M"')
  assert.equal(calls[2]?.variables.after, 'next')
})

test('Shopify distingue SKU inexistente, ambiguo y error de acceso', async (t) => {
  prepare(t, inventory([{ ...variant, sku: sku + '-XX' }]), inventory([variant, variant]), {
    errors: [{ message: 'secret' }],
  })
  assert.deepEqual(await shopify(sku), { configured: true, found: false })
  await assert.rejects(shopify(sku), /única variante/)
  await assert.rejects(shopify(sku), /no pudo completar/)
})

test('Shopify conserva stock y omite ventas si faltan permisos o líneas de pedidos', async (t) => {
  const sample = order('2026-12-01T03:00:00Z', 70)
  prepare(t, inventory(), { errors: [{ message: 'read_orders required' }] }, inventory(), {
    data: { orders: page([{ ...sample, lineItems: page(sample.lineItems.nodes, 'more') }]) },
  })
  const expected = { configured: true, found: true, stock: 12 }
  assert.deepEqual(await shopify(sku), expected)
  assert.deepEqual(await shopify(sku), expected)
})

test('Shopify diferencia stock sin seguimiento de un historial completo sin ventas', async (t) => {
  prepare(t, inventory([{ ...variant, inventoryItem: { tracked: false } }]), { data: { orders: page([]) } })
  assert.deepEqual(await shopify(sku), { configured: true, found: true, unitsByWeek: [0, 0, 0, 0] })
})
