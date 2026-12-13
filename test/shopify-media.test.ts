import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { test, type TestContext } from 'node:test'
import { shopifyDraftRoutes } from '../server/shopify-draft.ts'

const product = {
  title: 'The Handoff Board',
  description: 'One marker & three task cards.',
  sku: 'ONDA-8BAD003C3674',
  price: 24,
}
const inventory = { ideaId: '8bad003c3674', units: 100 }
const item = { ...product, inventory }
const origin = 'http://127.0.0.1:4173'
const store = 'draft-test.myshopify.com'
const target = 'https://shopify-staged-uploads.storage.googleapis.com/tmp/500/products/'
const file = (i: number) => target + 'board-' + i + '.png'
const location = {
  id: 'gid://shopify/Location/123',
  name: 'Miami',
  isActive: true,
  isFulfillmentService: false,
  fulfillsOnlineOrders: true,
}
const draft = { id: 'gid://shopify/Product/750', title: product.title, status: 'DRAFT' }
type Bundle = typeof inventory & {
  location: { id: string; name: string }
  images: { name: string; size: number; hash: string }[]
}
type Result = {
  status: number
  body: {
    inventory?: Bundle
    token?: string
    reused?: boolean
    uncertain?: boolean
    error?: string
    status?: string
  }
  png?: Buffer
}

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'onda-draft-media-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const names = ['relay.png', 'relay-life.png']
  const files = names.map((name, i) => ({
    name,
    mime: 'image/png' as const,
    bytes: Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from([i])]),
  }))
  const auth = { SHOPIFY_STORE: store, SHOPIFY_ADMIN_TOKEN: 'placeholder' }
  const shop = {
    id: 'gid://shopify/Shop/900',
    myshopifyDomain: store,
    currencyCode: 'USD',
    plan: { partnerDevelopment: true },
  }
  const credentials = {
    accessScopes: ['write_files', 'write_products', 'write_inventory'].map((handle) => ({ handle })),
  }
  const loc = { ...location }
  const variant = { sku: product.sku, price: '24.00' }
  const state = {
    stages: 0,
    uploads: 0,
    writes: 0,
    reads: 0,
    verify: 0,
    exists: false,
    rejectUpload: false,
    wrongHost: false,
    publicACL: false,
    changeLocation: false,
    processing: false,
    mediaFailed: false,
    publicDraft: false,
  }
  const answer = (data: unknown) => Response.json({ data })
  t.mock.method(globalThis, 'fetch', async (url: string | URL, options: RequestInit) => {
    const headers = new Headers(options.headers)
    assert.equal(options.redirect, 'error')
    if (options.method === 'PUT') {
      const i = state.uploads++ % files.length
      assert.equal(String(url), file(i) + '?signature=test-only')
      assert.equal(headers.get('x-shopify-access-token'), null)
      assert.equal(headers.get('acl'), 'private')
      assert.equal(headers.get('content_type'), 'image/png')
      assert.deepEqual(new Uint8Array(files[i].bytes), options.body)
      if (state.changeLocation) loc.name = 'New location'
      return new Response(null, { status: state.rejectUpload ? 401 : 200 })
    }
    assert.equal(url, 'https://' + store + '/admin/api/2026-10/graphql.json')
    assert.equal(headers.get('x-shopify-access-token'), auth.SHOPIFY_ADMIN_TOKEN)
    assert.equal(options.method, 'POST')
    const { query, variables } = JSON.parse(String(options.body))
    assert.doesNotMatch(
      query,
      /publishablePublish|productUpdate|fileUpdate|inventorySetQuantities|metafieldsSet/,
    )
    if (query.startsWith('query CheckDraftTarget')) {
      state.reads++
      assert.match(query, /plan \{ partnerDevelopment publicDisplayName \}/)
      assert.equal(variables.filter, 'sku:"' + product.sku + '"')
      return answer({
        shop,
        currentAppInstallation: credentials,
        productVariants: {
          nodes: state.exists ? [{ ...variant, product: draft }] : [],
          pageInfo: { hasNextPage: false },
        },
      })
    }
    if (query.startsWith('query OndaTestLocations')) {
      assert.match(query, /includeLegacy:false/)
      return answer({
        locations: { nodes: [{ ...loc, isActive: false }, { ...loc, isFulfillmentService: true }, loc] },
      })
    }
    if (query.startsWith('mutation StageOndaImages')) {
      state.stages++
      assert.deepEqual(
        variables.input,
        files.map(({ name, bytes }) => ({
          filename: name,
          mimeType: 'image/png',
          resource: 'IMAGE',
          httpMethod: 'PUT',
          fileSize: String(bytes.length),
        })),
      )
      return answer({
        stagedUploadsCreate: {
          userErrors: [],
          stagedTargets: files.map((_, i) => ({
            url: state.wrongHost
              ? 'https://invalid.example.org/tmp/1/image.png'
              : file(i) + '?signature=test-only',
            resourceUrl: file(i),
            parameters: [
              { name: 'acl', value: state.publicACL ? 'public-read' : 'private' },
              { name: 'content_type', value: 'image/png' },
            ],
          })),
        },
      })
    }
    if (query.startsWith('mutation CreateOndaDraft')) {
      state.writes++
      assert.equal(state.reads, 3)
      assert.equal(state.uploads, 2)
      assert.deepEqual(variables.input, {
        title: product.title,
        descriptionHtml: '<p>One marker &amp; three task cards.</p>',
        status: 'DRAFT',
        productOptions: [{ name: 'Title', values: [{ name: 'Default Title' }] }],
        files: files.map((_, i) => ({
          originalSource: file(i),
          alt: product.title,
          contentType: 'IMAGE',
          duplicateResolutionMode: 'APPEND_UUID',
        })),
        variants: [
          {
            ...variant,
            published: false,
            inventoryItem: { tracked: true },
            inventoryPolicy: 'DENY',
            inventoryQuantities: [{ locationId: location.id, name: 'available', quantity: inventory.units }],
            optionValues: [{ optionName: 'Title', name: 'Default Title' }],
          },
        ],
      })
      state.exists = true
      return answer({ productSet: { userErrors: [], product: { ...draft, variants: { nodes: [variant] } } } })
    }
    assert.match(query, /query VerifyOndaDraft/)
    assert.deepEqual(variables, { id: draft.id, location: location.id })
    state.verify++
    const media = files.map((_, i) => ({
      id: 'gid://shopify/MediaImage/' + (i + 10),
      mediaContentType: 'IMAGE',
      status: state.mediaFailed ? 'FAILED' : state.processing && state.verify === 1 ? 'PROCESSING' : 'READY',
    }))
    return answer({
      product: {
        ...draft,
        publishedAt: state.publicDraft ? '2030-01-01' : null,
        media: { nodes: media },
        variants: {
          nodes: [
            {
              ...variant,
              inventoryItem: {
                tracked: true,
                inventoryLevel: {
                  location: { id: location.id },
                  quantities: [{ name: 'available', quantity: 100 }],
                },
              },
            },
          ],
        },
      },
    })
  })
  type HttpResult = ServerResponse & { result: Result }
  const make = () =>
    shopifyDraftRoutes(
      (res, body, status = 200) => {
        ;(res as HttpResult).result = { status, body: body as Result['body'] }
      },
      dir,
      auth,
      async (id) => {
        assert.equal(id, inventory.ideaId)
        return files
      },
    )
  let run = make()
  async function call(path: string, data?: unknown) {
    const req = Readable.from(data ? [JSON.stringify(data)] : []) as IncomingMessage
    req.method = data ? 'POST' : 'GET'
    req.headers = { host: '127.0.0.1:4173', origin, 'content-type': 'application/json', 'x-onda-store': '1' }
    const response = {
      setHeader() {},
      end(png: Buffer) {
        response.result = { status: 200, body: {}, png }
      },
    } as unknown as HttpResult
    await run(req, response, new URL('/api/shopify-draft/' + path, origin))
    assert.doesNotMatch(JSON.stringify(response.result.body), /signature=test-only|placeholder/)
    return response.result
  }
  async function review() {
    const r = await call('review', item)
    assert.equal(r.status, 200, r.body.error)
    assert.equal(r.body.status, 'DRAFT')
    assert.equal(r.body.inventory!.units, inventory.units)
    assert.deepEqual(r.body.inventory!.location, { id: location.id, name: location.name })
    assert.deepEqual(
      r.body.inventory!.images.map((img) => img.name),
      names,
    )
    return { token: r.body.token, product, inventory: r.body.inventory!, confirm: true, confirmMedia: true }
  }
  return {
    call,
    review,
    dir,
    shop,
    credentials,
    state,
    files,
    loc,
    restart: () => {
      run = make()
    },
  }
}
test('La vista previa local muestra las imágenes exactas. La confirmación crea un único DRAFT con stock y fotos verificadas', async (t) => {
  const { review, state, call, dir, files, restart } = await fixture(t)
  const approved = await review()
  const src = 'image/' + inventory.ideaId + '/0/' + approved.inventory.images[0].hash
  assert.deepEqual((await call(src)).png, files[0].bytes)
  assert.equal((await call(src.replace('/0/', '/1/'))).status, 404)
  assert.equal(state.stages, 0)
  state.processing = true
  const [ok, dup] = await Promise.all([call('create', approved), call('create', approved)])
  assert.equal(ok.status, 200, ok.body.error)
  assert.deepEqual(ok.body.inventory, approved.inventory)
  assert.equal(dup.status, 409)
  assert.equal(state.verify, 2)
  assert.equal((await call(src)).status, 404)
  restart()
  const repeated = await call('create', await review())
  assert.equal(repeated.body.reused, true)
  assert.equal(state.verify, 3)
  assert.equal(state.writes, 1)
  assert.equal(state.stages, 1)
  const receipt = await readFile(
    join(
      dir,
      (await readdir(dir)).find((name) => !name.startsWith('proof-'))!,
    ),
    'utf8',
  )
  assert.doesNotMatch(receipt, /signature|placeholder|\.png|media|Miami/i)
  const proof = JSON.parse(await readFile(join(dir, 'proof-' + inventory.ideaId + '.json'), 'utf8'))
  assert.equal(proof.productId, '750')
  assert.equal(proof.store, store)
  assert.equal(proof.images, 2)
  assert.equal(proof.units, 100)
  assert.deepEqual(proof.product, product)
})
test('Ni stock ni imágenes en cuentas de producción o con ubicación, permisos o SKU inválidos', async (t) => {
  const { call, state, credentials, shop, loc } = await fixture(t)
  for (const bad of [
    { units: 0 },
    { units: -1 },
    { units: 2.5 },
    { ideaId: 'ffffffffffff' },
    { files: ['https://other'] },
    { locationId: location.id },
  ]) {
    assert.equal((await call('review', { ...item, inventory: { ...inventory, ...bad } })).status, 400)
  }
  assert.equal(state.reads, 0)
  shop.plan.partnerDevelopment = false
  assert.equal((await call('review', item)).status, 409)
  shop.plan.partnerDevelopment = true
  for (const missing of ['write_files', 'write_inventory']) {
    const previous = credentials.accessScopes
    credentials.accessScopes = previous.filter((x) => x.handle !== missing)
    assert.equal((await call('review', item)).status, 403)
    credentials.accessScopes = previous
  }
  loc.fulfillsOnlineOrders = false
  assert.equal((await call('review', item)).status, 409)
  loc.fulfillsOnlineOrders = true
  state.exists = true
  assert.equal((await call('review', item)).status, 409)
  assert.equal(state.stages, 0)
})
test('La aprobación vincula archivos, tienda de prueba, sucursal y cantidad. Cambiarlos invalida el permiso', async (t) => {
  const { call, review, state, files, loc, shop } = await fixture(t)
  for (const patch of [
    { confirmMedia: false },
    { inventory: { ...inventory, units: 3 } },
    { inventory: null },
  ]) {
    assert.equal((await call('create', { ...(await review()), ...patch })).status, 409)
  }
  let approved = await review()
  files[0].bytes[8]++
  assert.equal((await call('create', approved)).status, 409)
  approved = await review()
  loc.name = 'Changed'
  assert.equal((await call('create', approved)).status, 409)
  loc.name = location.name
  approved = await review()
  shop.plan.partnerDevelopment = false
  assert.equal((await call('create', approved)).status, 409)
  assert.equal(state.stages, 0)
})
test('Se rechazan destinos y permisos de carga inseguros. Ante una carga fallida nunca se crea el producto', async (t) => {
  const { call, review, state } = await fixture(t)
  state.wrongHost = true
  assert.equal((await call('create', await review())).status, 422)
  state.wrongHost = false
  state.publicACL = true
  assert.equal((await call('create', await review())).status, 422)
  assert.equal(state.uploads, 0)
  state.publicACL = false
  state.rejectUpload = true
  assert.equal((await call('create', await review())).status, 422)
  assert.equal(state.uploads, 1)
  assert.equal(state.writes, 0)
})
test('Después de subir archivos temporales se vuelven a verificar la sucursal y el SKU', async (t) => {
  const { call, review, state } = await fixture(t)
  state.changeLocation = true
  assert.equal((await call('create', await review())).status, 409)
  assert.equal(state.uploads, 2)
  assert.equal(state.writes, 0)
})
test('Ante imágenes fallidas o producto publicado no se declara éxito ni se repite la creación', async (t) => {
  const { call, review, state } = await fixture(t)
  state.mediaFailed = true
  assert.equal((await call('create', await review())).body.uncertain, true)
  state.mediaFailed = false
  state.publicDraft = true
  assert.equal((await call('create', await review())).body.uncertain, true)
  assert.equal(state.writes, 1)
})
