import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shopifyCloud } from '../server/shopify-cloud.ts'
import { storeCopy } from '../src/store-copy.ts'
import { marketEntry, toIdea } from '../src/markets.ts'
import { origin } from '../server/cloud-session.ts'
test('La ficha de producción se aprueba por sesión y no se duplica, publica ni carga stock', async (t) => {
  const store = 'sample-shop.myshopify.com'
  const shopId = 'gid://shopify/Shop/111'
  const id = '2b2c18e1b4da'
  const o = toIdea(marketEntry(id)!)
  const { title, description, includes, sku } = storeCopy(o)
  const product = { title, description: description + ' ' + includes, sku, price: o.price }
  const env = { ...process.env }
  t.after(() => {
    process.env = env
  })
  Object.assign(process.env, {
    SHOPIFY_STORE: store,
    SHOPIFY_SHOP_ID: shopId,
    ONDA_SESSION_SECRET: '12'.repeat(32),
    SHOPIFY_CLIENT_ID: 'fixture',
    SHOPIFY_CLIENT_SECRET: 'fixture',
  })
  let writes = 0
  let bytes = '00'
  let target = shopId
  const location = { id: 'gid://shopify/Location/1', name: 'Central' }
  const saved = {
    id: 'gid://shopify/Product/2',
    status: 'DRAFT',
    title,
    variants: {
      nodes: [
        {
          sku,
          price: o.price.toFixed(2),
          inventoryItem: {
            tracked: true,
            inventoryLevel: { location, quantities: [{ name: 'available', quantity: 0 }] },
          },
        },
      ],
    },
  }
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, opts?: RequestInit) => {
    if ([0, 1].some((i) => String(url) === origin + '/demo-assets/' + id + '/' + i + '.png'))
      return new Response(Buffer.from('89504e470d0a1a0a' + bytes, 'hex'), {
        headers: { 'Content-Type': 'image/png' },
      })
    if (String(url) === 'https://' + store + '/admin/oauth/access_token')
      return Response.json({ access_token: 'test' })
    assert.equal(String(url), 'https://' + store + '/admin/api/2026-10/graphql.json')
    const { query, variables } = JSON.parse(String(opts?.body))
    const data = (data: unknown) => Response.json({ data })
    if (query.includes('CheckDraftTarget'))
      return data({
        shop: { id: target, myshopifyDomain: store, currencyCode: 'USD' },
        currentAppInstallation: {
          accessScopes: ['write_products', 'write_files', 'write_inventory'].map((handle) => ({ handle })),
        },
        productVariants: { nodes: writes ? [saved] : [], pageInfo: { hasNextPage: false } },
      })
    if (query.includes('OndaTestLocations'))
      return data({
        locations: {
          nodes: [{ ...location, isActive: true, fulfillsOnlineOrders: true, isFulfillmentService: false }],
        },
      })
    if (query.includes('CreateOndaDraft')) {
      const i = variables.input
      assert.equal(i.status, 'DRAFT')
      assert.equal(i.id, undefined)
      assert.equal(i.variants[0].sku, sku)
      assert.equal(i.variants[0].inventoryPolicy, 'DENY')
      assert.equal(i.variants[0].inventoryQuantities[0].quantity, 0)
      assert.equal(i.files[0].originalSource, origin + '/demo-assets/' + id + '/0.png')
      assert.equal(i.files[1].originalSource, origin + '/demo-assets/' + id + '/1.png')
      writes++
      return data({ productSet: { product: saved, userErrors: [] } })
    }
    if (query.includes('VerifyOndaDraft'))
      return data({
        product: {
          ...saved,
          publishedAt: null,
          media: {
            nodes: ['front', 'life'].map((id) => ({ id, status: 'READY', mediaContentType: 'IMAGE' })),
          },
        },
      })
    throw Error()
  })
  const review = { action: 'review', ...product, inventory: { ideaId: id, units: 0 } }
  const run = (input: Record<string, unknown>) => shopifyCloud(input, 'test-session')
  await assert.rejects(run({ ...review, inventory: { ideaId: id, units: 1 } }))
  await assert.rejects(
    run({ ...review, sku: 'ONDA-111111111111', inventory: { ideaId: '111111111111', units: 0 } }),
  )
  await assert.rejects(run({ ...review, title: 'Other title' }))
  const result = await run(review)
  assert('token' in result)
  const request = {
    action: 'create',
    product,
    token: result.token,
    confirm: true,
    confirmMedia: true,
    inventory: result.inventory,
  }
  await assert.rejects(shopifyCloud(request, 'another-session'))
  await assert.rejects(run({ ...request, confirm: false }))
  await assert.rejects(run({ ...request, confirmMedia: false }))
  await assert.rejects(run({ ...request, product: { ...product, price: 3 } }))
  target = 'gid://shopify/Shop/222'
  await assert.rejects(run(request))
  target = shopId
  bytes = '01'
  await assert.rejects(run(request))
  bytes = '00'
  assert.equal(writes, 0)
  const receipt = await run(request)
  assert('url' in receipt)
  assert.equal(receipt.status, 'DRAFT')
  await assert.rejects(run(request))
  assert.equal(writes, 1)
})
