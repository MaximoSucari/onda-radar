import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { test, type TestContext } from 'node:test'
import { shopifyDraftRoutes } from '../server/shopify-draft.ts'

const product = {
  title: 'Daily Handoff Board',
  description: 'Tasks & routines\n<safe text>',
  price: 24,
  sku: 'ONDA-BOARD',
}
const shop = 'pilot.myshopify.com'
const base = '/api/shopify-draft'
const host = '127.0.0.1:4173'
const origin = 'http://' + host
const headers = { 'x-onda-store': '1', origin, host, 'content-type': 'application/json' }
const created = { id: 'gid://shopify/Product/300', status: 'DRAFT', title: product.title }
type Body = {
  token?: string
  expires?: number
  store?: string
  product?: typeof product
  error?: string
  uncertain?: boolean
  reused?: boolean
}
async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'onda-shopify-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const env = { SHOPIFY_STORE: 'Pilot', SHOPIFY_ADMIN_TOKEN: 'fake-only' }
  const listed = { sku: product.sku, price: '24.00', product: created }
  const check = {
    shop: { id: 'gid://shopify/Shop/100', myshopifyDomain: shop, currencyCode: 'USD' },
    currentAppInstallation: { accessScopes: [{ handle: 'write_products' }] },
    productVariants: { nodes: [] as (typeof listed)[], pageInfo: { hasNextPage: false } },
  }
  const remote = {
    writes: [] as unknown[],
    calls: 0,
    async result() {
      check.productVariants.nodes = [listed]
      return Response.json({
        data: {
          productSet: {
            product: { ...created, variants: { nodes: [{ sku: product.sku, price: '24.00' }] } },
            userErrors: [],
          },
        },
      })
    },
  }
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    remote.calls++
    assert.equal(url, 'https://' + shop + '/admin/api/2026-10/graphql.json')
    assert.equal(init.method, 'POST')
    assert.equal(init.redirect, 'error')
    assert.equal(new Headers(init.headers).get('X-Shopify-Access-Token'), env.SHOPIFY_ADMIN_TOKEN)
    const { query, variables } = JSON.parse(String(init.body))
    if (query.startsWith('query CheckDraftTarget')) {
      assert.deepEqual(variables, { filter: 'sku:"ONDA-BOARD"' })
      return Response.json({ data: check })
    }
    assert.match(query, /mutation CreateOndaDraft/)
    assert.match(query, /productSet\(input:\$input, synchronous:true\)/)
    assert.doesNotMatch(
      query,
      /identifier|productUpdate|inventoryQuantities|publishablePublish|Order|Customer|Email/,
    )
    remote.writes.push(variables.input)
    return remote.result()
  })
  type Reply = { status: number; body: Body }
  type Response = ServerResponse & { value: Reply }
  const handler = () =>
    shopifyDraftRoutes(
      (res, value, status = 200) => {
        ;(res as Response).value = { status, body: value as Body }
      },
      dir,
      env,
    )
  let run = handler()
  async function call(
    path: string,
    data: unknown = {},
    opts: { headers?: Record<string, string>; method?: string } = {},
  ) {
    const req = Readable.from([
      Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)),
    ]) as IncomingMessage
    req.method = opts.method ?? (path ? 'POST' : 'GET')
    req.headers = opts.headers ?? headers
    const res = { setHeader() {} } as unknown as Response
    await run(req, res, new URL(base + path, origin))
    assert.equal(JSON.stringify(res.value).includes('fake-only'), false)
    return res.value
  }
  async function review() {
    const r = await call('/review', product)
    assert.equal(r.status, 200)
    assert.match(r.body.token!, /^[0-9a-f]{64}$/)
    assert.ok(r.body.expires! > Date.now())
    assert.equal(r.body.store, shop)
    assert.deepEqual(r.body.product, product)
    return { token: r.body.token, confirm: true, product }
  }
  return {
    call,
    env,
    remote,
    check,
    listed,
    dir,
    review,
    restart: () => {
      run = handler()
    },
  }
}

test('El estado es local y restringe la API al dominio de tienda y a solicitudes del mismo origen', async (t) => {
  const { call, env, remote } = await fixture(t)
  assert.deepEqual((await call('')).body, { configured: true, store: shop })
  assert.equal((await call('/review', product, { method: 'GET' })).status, 405)
  for (const h of [
    { ...headers, origin: 'https://other.example' },
    { ...headers, 'x-onda-store': '' },
    { ...headers, 'content-type': 'text/plain' },
  ])
    assert.equal((await call('/review', product, { headers: h })).status, 403)
  assert.equal((await call('/review', '{')).status, 400)
  assert.equal((await call('/review', '1'.repeat(32001))).status, 413)
  for (const name of [
    '',
    'https://pilot.myshopify.com',
    'shop.myshopify.com.test',
    'bad.example',
    'admin.myshopify.com/path',
    'bad@pilot.myshopify.com',
    '-fake',
  ]) {
    env.SHOPIFY_STORE = name
    assert.deepEqual((await call('')).body, { configured: false, store: '' })
    assert.equal((await call('/review', product)).status, 409)
  }
  env.SHOPIFY_STORE = shop
  env.SHOPIFY_ADMIN_TOKEN = ''
  assert.equal((await call('/review', product)).status, 409)
  assert.equal(remote.calls, 0)
})
test('Nunca se admiten IDs, publicaciones, inventario, HTML activo o campos sin revisar', async (t) => {
  const { call, remote } = await fixture(t)
  for (const extra of [
    { price: 0 },
    { price: 10.237 },
    { price: '5' },
    { sku: 'bad" AND *' },
    { title: 'bad\nname' },
    { description: '  ' },
    { description: 'x'.repeat(5001) },
    { id: 'gid://shopify/Product/1' },
    { status: 'ACTIVE' },
    { published: true },
    { inventoryQuantities: [] },
    { files: ['https://example.org'] },
  ])
    assert.equal((await call('/review', { ...product, ...extra })).status, 400)
  assert.equal(remote.calls, 0)
})
test('Revisión y aprobación exactas, un único borrador sin publicación y sin reenvío al reiniciar', async (t) => {
  const { call, remote, review, restart, dir } = await fixture(t)
  const approved = await review()
  assert.equal(remote.writes.length, 0)
  const result = await call('/create', approved)
  assert.deepEqual(result, {
    status: 200,
    body: {
      store: shop,
      id: created.id,
      url: 'https://' + shop + '/admin/products/300',
      status: 'DRAFT',
      reused: false,
    },
  })
  assert.deepEqual(remote.writes, [
    {
      title: product.title,
      descriptionHtml: '<p>Tasks &amp; routines<br>&lt;safe text&gt;</p>',
      status: 'DRAFT',
      productOptions: [{ name: 'Title', values: [{ name: 'Default Title' }] }],
      variants: [
        {
          sku: product.sku,
          price: '24.00',
          published: false,
          optionValues: [{ optionName: 'Title', name: 'Default Title' }],
        },
      ],
    },
  ])
  assert.equal((await call('/create', approved)).status, 409)
  const receipt = await readFile(join(dir, (await readdir(dir))[0]), 'utf8')
  assert.doesNotMatch(receipt, /fake-only|Daily Handoff Board|ONDA-BOARD/)
  restart()
  assert.equal((await call('/create', await review())).body.reused, true)
  assert.equal((await call('/review', { ...product, price: 25 })).status, 409)
  assert.equal(remote.writes.length, 1)
})
test('Una revisión no se puede modificar, reemplazar, vencer, reutilizar ni transferir entre cuentas', async (t) => {
  const { call, remote, review, env, check } = await fixture(t)
  for (const extra of [
    { confirm: false },
    { confirm: 'true' },
    { published: true },
    { product: { ...product, price: 1 } },
    { product: { ...product, id: 'override' } },
  ]) {
    const body = await review()
    assert.equal((await call('/create', { ...body, ...extra })).status, 409)
    assert.equal((await call('/create', body)).status, 409)
  }
  const first = await review()
  const second = await review()
  assert.equal((await call('/create', first)).status, 409)
  env.SHOPIFY_ADMIN_TOKEN = 'other-placeholder'
  assert.equal((await call('/create', second)).status, 409)
  const switched = await review()
  check.shop.id = 'gid://shopify/Shop/200'
  assert.equal((await call('/create', switched)).status, 409)
  const expired = await review()
  const now = Date.now()
  t.mock.method(Date, 'now', () => now + 610000)
  assert.equal((await call('/create', expired)).status, 409)
  assert.equal(remote.writes.length, 0)
})
test('Comprueba la moneda USD, el dominio, SKU libre y permisos incluso después de revisar', async (t) => {
  const { call, remote, review, listed, check } = await fixture(t)
  check.shop.currencyCode = 'CAD'
  assert.equal((await call('/review', product)).status, 409)
  check.shop.currencyCode = 'USD'
  const approved = await review()
  check.shop.currencyCode = 'EUR'
  assert.equal((await call('/create', approved)).status, 409)
  check.shop.currencyCode = 'USD'
  check.shop.myshopifyDomain = 'other.myshopify.com'
  assert.equal((await call('/review', product)).status, 409)
  check.shop.myshopifyDomain = shop
  check.currentAppInstallation.accessScopes = []
  assert.equal((await call('/review', product)).status, 403)
  check.currentAppInstallation.accessScopes = [{ handle: 'write_products' }]
  check.productVariants.nodes = [listed]
  assert.equal((await call('/review', product)).status, 409)
  assert.equal(remote.writes.length, 0)
})
test('Ante resultado incierto bloquea otro intento, incluso tras reiniciar y editar el título', async (t) => {
  const { call, remote, review, restart } = await fixture(t)
  remote.result = async () => {
    throw new Error('fake-only')
  }
  const response = await call('/create', await review())
  assert.equal(response.body.uncertain, true)
  restart()
  assert.equal((await call('/review', { ...product, title: 'New title' })).body.uncertain, true)
  assert.equal(remote.writes.length, 1)
})
test('Una respuesta no verificada y un doble clic no habilitan otra mutación', async (t) => {
  const { call, remote, review } = await fixture(t)
  remote.result = async () =>
    Response.json({ data: { productSet: { product: { ...created, status: 'ACTIVE' }, userErrors: [] } } })
  const input = await review()
  const both = await Promise.all([call('/create', input), call('/create', input)])
  assert.ok(both.some((x) => x.body.uncertain))
  assert.equal((await call('/review', product)).body.uncertain, true)
  assert.equal(remote.writes.length, 1)
})
test('El rechazo explícito de Shopify requiere otra revisión y no genera un producto local ficticio', async (t) => {
  const { call, remote, review } = await fixture(t)
  remote.result = async () =>
    Response.json({ data: { productSet: { product: null, userErrors: [{ message: 'fake-only' }] } } })
  const input = await review()
  assert.equal((await call('/create', input)).status, 422)
  assert.equal((await call('/create', input)).status, 409)
  await review()
  assert.equal(remote.writes.length, 1)
})
