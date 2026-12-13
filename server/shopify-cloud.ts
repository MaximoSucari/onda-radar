import { isDeepStrictEqual } from 'node:util'
import current from '../data/ultimo-informe.json' with { type: 'json' }
import archived from '../data/archivo-usa.json' with { type: 'json' }
import { marketEntry, toIdea, photoFiles } from '../src/markets.ts'
import { storeCopy } from '../src/store-copy.ts'
import type { Opportunity } from '../src/research.ts'
import { origin, ideaId, seal, unseal } from './cloud-session.ts'
import {
  DraftError,
  checkQuery,
  readShopProduct,
  graphql,
  devLocation,
  stockInput,
  productInput,
  resolveImages,
  draftInput,
  mutation,
  matches,
  verifyInventory,
  uncertain,
  expired,
  type Inventory,
  type Product,
  type Create,
  type Check,
} from './shopify-draft.ts'

type Proposal = { product: Product; inventory: Inventory; store: string; shopId: string; session: string }
const pending = new Set<string>()
function known(value: unknown) {
  const id = ideaId(value)
  const entry = marketEntry(id)
  const o = entry
    ? toIdea(entry)
    : ([...current.ideas, ...archived.ideas].find((i) => i.id === id) as Opportunity | undefined)
  if (!id || !o || o.kind !== 'Producto') throw new DraftError(400, 'Elegí un producto del catálogo de Onda.')
  const copy = storeCopy(o)
  return {
    id,
    copy,
    description: [copy.description, copy.includes, entry ? '' : 'Concept images. Coming soon.']
      .join(' ')
      .trim(),
    count: entry ? photoFiles(entry).length : 2,
  }
}

async function appAccess(store: string) {
  const { SHOPIFY_CLIENT_ID: client_id, SHOPIFY_CLIENT_SECRET: client_secret } = process.env
  if (!client_id || !client_secret) throw new DraftError(503, 'Revisá la configuración de Shopify.')
  const res = await fetch('https://' + store + '/admin/oauth/access_token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id, client_secret }),
    redirect: 'error',
    signal: AbortSignal.timeout(9000),
  })
  const secret = (await res.json()).access_token
  if (!res.ok || !secret) throw new DraftError(502, 'No pudimos conectar la aplicación de Shopify.')
  return { store, secret }
}
function imageUrl(id: string, index: number) {
  return origin + '/demo-assets/' + id + '/' + index + '.png'
}
function assets(item: ReturnType<typeof known>) {
  return resolveImages(item.id, async (id) =>
    Promise.all(
      Array.from({ length: item.count }, async (_, i) => {
        const r = await fetch(imageUrl(id, i), { redirect: 'error', signal: AbortSignal.timeout(12000) })
        if (!r.ok || r.headers.get('content-type')?.split(';')[0] !== 'image/png') throw Error()
        return {
          bytes: Buffer.from(await r.arrayBuffer()),
          name: id + '-' + i + '.png',
          mime: 'image/png' as const,
        }
      }),
    ),
  )
}
export async function shopifyCloud(body: Record<string, unknown>, session: string) {
  const { SHOPIFY_STORE: store, SHOPIFY_SHOP_ID: shopId } = process.env
  if (
    !store ||
    !/^[a-z0-9-]+\.myshopify\.com$/.test(store) ||
    !shopId ||
    !/^gid:\/\/shopify\/Shop\/\d+$/.test(shopId) ||
    !session
  )
    throw expired()
  function pin(shop: Check['shop']) {
    if (shop.id !== shopId || shop.myshopifyDomain !== store || shop.currencyCode !== 'USD')
      throw new DraftError(403, 'La cuenta o la moneda no coincide con la tienda autorizada.')
  }
  if (body.action === 'status') return { configured: true, store, zeroStock: true }
  if (body.action === 'live') {
    const { copy } = known(body.ideaId)
    const live = await readShopProduct(copy.sku, await appAccess(store), pin)
    return { ...live, checkedAt: new Date().toISOString() }
  }
  const write = body.action === 'create'
  const ticket = write ? unseal<Proposal>('shopify-review', body.token) : undefined
  if (
    write &&
    (!ticket ||
      ticket.session !== session ||
      ticket.shopId !== shopId ||
      ticket.store !== store ||
      Object.keys(body).length !== 6 ||
      body.confirm !== true ||
      body.confirmMedia !== true ||
      !isDeepStrictEqual(ticket.product, body.product) ||
      !isDeepStrictEqual(ticket.inventory, body.inventory))
  )
    throw expired()
  if (!write && body.action !== 'review') throw new DraftError(400, 'Acción de Shopify no válida.')
  const { inventory: stock, action, ...fields } = body
  const product = ticket?.product ?? productInput(fields)
  const inventoryInput = ticket ? { ideaId: ticket.inventory.ideaId, units: 0 } : stock
  const checked = stockInput(inventoryInput, product.sku, true)
  const item = known(checked.ideaId)
  if (
    product.title !== item.copy.title ||
    product.description !== item.description ||
    product.sku !== item.copy.sku
  )
    throw expired()
  const { sku } = product
  if (write && pending.has(sku)) throw new DraftError(409, 'Este borrador ya se está guardando.')
  if (write) pending.add(sku)
  try {
    const [auth, { images }] = await Promise.all([appAccess(store), assets(item)])
    const target = await graphql<Check>(auth, checkQuery, { filter: 'sku:"' + sku + '"' })
    pin(target.shop)
    if (!target.currentAppInstallation.accessScopes.some((s) => s.handle === 'write_products'))
      throw new DraftError(403, 'Falta el permiso para crear productos.')
    if (target.productVariants.pageInfo.hasNextPage || target.productVariants.nodes.length !== 0)
      throw new DraftError(409, 'El SKU ya existe en la tienda. Actualizá la ficha para abrirlo.')
    const location = await devLocation(auth, target, shopId)
    const inventory: Inventory = { ...checked, location, images }
    const proposal = { store, shopId, product, inventory, session }
    if (!write)
      return {
        token: seal('shopify-review', proposal, 600),
        expires: Date.now() + 600000,
        store,
        currency: 'USD',
        status: 'DRAFT',
        product,
        inventory,
      }
    if (!isDeepStrictEqual(ticket, proposal) || !unseal('shopify-review', body.token)) throw expired()
    // No identifier, product or variant ID is ever sent. A deterministic handle
    // inside the input also guards against a concurrent creation with the same SKU.
    const input = {
      ...draftInput(
        product,
        inventory,
        images.map((_, i) => imageUrl(item.id, i)),
      ),
      handle: sku.toLowerCase(),
    }
    const { productSet } = await graphql<Create>(auth, mutation, { input }).catch(() => {
      throw uncertain()
    })
    if (!Array.isArray(productSet?.userErrors)) throw uncertain()
    if (productSet.userErrors.length && productSet.product === null)
      throw new DraftError(422, 'Shopify rechazó la ficha. Verificá si ya existe el producto.')
    const p = productSet.product
    if (
      !p ||
      productSet.userErrors.length ||
      p.variants?.nodes?.length !== 1 ||
      !matches(p, p.variants.nodes[0], product)
    )
      throw uncertain()
    await verifyInventory(auth, p.id, product, inventory)
    return {
      id: p.id,
      url: 'https://' + store + '/admin/products/' + p.id.split('/').pop(),
      store,
      status: 'DRAFT',
      reused: false,
      inventory,
    }
  } finally {
    if (write) pending.delete(sku)
  }
}
