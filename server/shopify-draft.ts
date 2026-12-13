import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { access, lstat, mkdir, mkdtemp, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { isDeepStrictEqual, promisify } from 'node:util'
import type { ProductImage as Image } from './product-images.ts'
import { saveShopProof } from './shop-proof.ts'

type Send = (response: ServerResponse, value: unknown, status?: number) => void
type Product = { title: string; description: string; price: number; sku: string }
type Trial = { store: string; shopId: string; expiresAt: number; root: string; allowBasic?: true }
type Account = { store: string; secret: string } | Trial
type LoadImages = (id: string) => Promise<Image[]>
type Stock = { ideaId: string; units: number }
type Location = { id: string; name: string }
type Inventory = Stock & {
  trial?: true
  location: Location
  images: { name: string; hash: string; size: number }[]
}
type Review = {
  product: Product
  inventory?: Inventory
  shopId: string
  credentials: string
  expires: number
  file: string
}
type Receipt = { digest: string; id?: string }
type RemoteProduct = { id: string; status: string; title: string }
type Variant = { sku: string; price: string }
type Check = {
  shop: {
    id: string
    currencyCode: string
    myshopifyDomain: string
    plan?: { partnerDevelopment: boolean; publicDisplayName?: string }
  }
  currentAppInstallation: { accessScopes: { handle: string }[] }
  productVariants: { nodes: (Variant & { product: RemoteProduct })[]; pageInfo: { hasNextPage: boolean } }
}
export type ShopifyLive = {
  shop: {
    name: string
    myshopifyDomain: string
    currencyCode: string
    plan: { publicDisplayName: string }
  }
  productVariants: {
    nodes: (Variant & {
      inventoryQuantity: number | null
      inventoryPolicy: string
      product: RemoteProduct & {
        description: string
        handle: string
        publishedAt: string | null
        onlineStoreUrl: string | null
        media: { nodes: { status: string }[] }
      }
    })[]
  }
}
type Create = {
  productSet: { product: (RemoteProduct & { variants: { nodes: Variant[] } }) | null; userErrors: unknown[] }
}
type UploadTarget = { url: string; resourceUrl: string; parameters: { name: string; value: string }[] }
type Verification = {
  product: RemoteProduct & {
    publishedAt: string | null
    variants: {
      nodes: (Variant & {
        inventoryItem: {
          tracked: boolean
          inventoryLevel: {
            location: { id: string }
            quantities: { name: string; quantity: number }[]
          } | null
        }
      })[]
    }
    media: { nodes: { id: string; mediaContentType: string; status: string }[] }
  }
}

// productSet without identifier, product ID, handle or variant IDs is create-only.
// One default variant lets us set SKU and USD price in the same mutation.
const checkQuery = `query CheckDraftTarget($filter: String!) {
  shop { id myshopifyDomain currencyCode plan { partnerDevelopment publicDisplayName } }
  currentAppInstallation { accessScopes { handle } }
  productVariants(first: 2, query: $filter) {
    nodes { sku price product { id title status } }
    pageInfo { hasNextPage }
  }
}`
const liveQuery = `query ReadOndaProduct($filter: String!) {
  shop { id name myshopifyDomain currencyCode plan { partnerDevelopment publicDisplayName } }
  productVariants(first: 2, query: $filter) {
    nodes { sku price inventoryQuantity inventoryPolicy
      product { id title description status handle publishedAt onlineStoreUrl
        media(first: 10) { nodes { status } }
      }
    }
  }
}`
const locationsQuery = `query OndaTestLocations {
  locations(first: 25, includeInactive:false, includeLegacy:false) {
    nodes { id name isActive fulfillsOnlineOrders isFulfillmentService }
  }
}`
const stageMutation = `mutation StageOndaImages($input:[StagedUploadInput!]!) {
  stagedUploadsCreate(input:$input) {
    stagedTargets { url resourceUrl parameters { name value } }
    userErrors { field message }
  }
}`
const verifyQuery = `query VerifyOndaDraft($id: ID!, $location: ID!) {
  product(id:$id) {
    id title status publishedAt
    variants(first:2) { nodes {
      sku price
      inventoryItem {
        tracked
        inventoryLevel(locationId:$location) { location { id } quantities(names:["available"]) {name quantity} }
      }
    } }
    media(first:11) { nodes { id mediaContentType status } }
  }
}`
const mutation = `mutation CreateOndaDraft($input: ProductSetInput!) {
  productSet(input:$input, synchronous:true) {
    product { id status title variants(first:2) { nodes { sku price } } }
    userErrors { field message }
  }
}`

class DraftError extends Error {
  status: number
  uncertain: boolean
  constructor(status: number, message: string, uncertain = false) {
    super(message)
    this.status = status
    this.uncertain = uncertain
  }
}
const uncertain = () =>
  new DraftError(
    409,
    'No se pudo verificar el borrador. Revisá el SKU en Shopify antes de continuar. Onda bloqueó los reintentos.',
    true,
  )
const expired = () => new DraftError(409, 'Revisá el producto y la tienda nuevamente antes de guardar.')
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const productId = /^gid:\/\/shopify\/Product\/([1-9]\d*)$/
const isRecord = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)

function account(env: NodeJS.ProcessEnv): Account | undefined {
  const name = env.SHOPIFY_STORE?.trim()
    .toLowerCase()
    .replace(/\.myshopify\.com$/, '')
  const secret = env.SHOPIFY_ADMIN_TOKEN?.trim()
  if (
    !name ||
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(name) ||
    !secret ||
    !/^[\x21-\x7e]+$/.test(secret)
  )
    return
  return { store: name + '.myshopify.com', secret }
}
const executable = (root: string) => join(root, 'cli', 'node_modules', '.bin', 'shopify')
// A trial is authorized only on disk. The browser cannot set the account,
// expiry, executable, scopes, or GraphQL documents used by the CLI.
async function trialAccount(root: string): Promise<Trial | undefined> {
  const filename = join(root, 'shopify-trial.json')
  try {
    const info = await lstat(filename)
    if (
      !info.isFile() ||
      info.size > 1024 ||
      info.mode & 0o077 ||
      (process.getuid && info.uid !== process.getuid())
    )
      return
    const data: unknown = JSON.parse(await readFile(filename, 'utf8'))
    if (
      !isRecord(data) ||
      Object.keys(data).length !== (data.allowBasic === true ? 4 : 3) ||
      typeof data.store !== 'string' ||
      !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.myshopify\.com$/.test(data.store) ||
      typeof data.shopId !== 'string' ||
      !/^gid:\/\/shopify\/Shop\/[1-9]\d*$/.test(data.shopId) ||
      typeof data.expiresAt !== 'number' ||
      !Number.isSafeInteger(data.expiresAt) ||
      data.expiresAt <= Date.now()
    )
      return
    await access(executable(root), 1)
    return {
      store: data.store,
      shopId: data.shopId,
      expiresAt: data.expiresAt,
      root,
      ...(data.allowBasic === true ? { allowBasic: true as const } : {}),
    }
  } catch {
    return
  }
}
async function configured(env: NodeJS.ProcessEnv, root?: string) {
  return account(env) ?? (root ? await trialAccount(root) : undefined)
}
async function requireTrial(auth: Trial) {
  if (!isDeepStrictEqual(auth, await trialAccount(auth.root))) throw expired()
}
const runCli = promisify(execFile)
async function viaCLI<T>(auth: Trial, query: string, variables: object): Promise<T> {
  const write = query === stageMutation || query === mutation
  if (!write && ![checkQuery, locationsQuery, verifyQuery, liveQuery].includes(query)) throw expired()
  await requireTrial(auth)
  const dir = await mkdtemp(join(auth.root, 'shopify-request-'))
  try {
    const operation = join(dir, 'operation.graphql')
    const vars = join(dir, 'variables.json')
    await writeFile(operation, query, { mode: 0o600, flag: 'wx' })
    await writeFile(vars, JSON.stringify(variables), { mode: 0o600, flag: 'wx' })
    const args = [
      'store',
      'execute',
      '--no-input',
      '--json',
      '--no-color',
      '--store',
      auth.store,
      '--version',
      '2026-10',
      '--query-file',
      operation,
      '--variable-file',
      vars,
    ]
    if (write) args.push('--allow-mutations')
    await requireTrial(auth)
    const { stdout } = await runCli(executable(auth.root), args, {
      cwd: dir,
      shell: false,
      timeout: 45000,
      maxBuffer: 2 * 1024 * 1024,
      encoding: 'utf8',
      env: { HOME: process.env.HOME, PATH: process.env.PATH, SHOPIFY_CLI_NO_ANALYTICS: '1' },
    })
    const body = JSON.parse(stdout)
    if (!body?.data || body.errors?.length) throw new Error()
    return body.data
  } catch {
    // execFile errors may contain credentials, signed URLs or returned data.
    throw new Error('Shopify CLI no confirmó la operación.')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
function productInput(data: Record<string, unknown>): Product {
  const { title, description, price, sku } = data
  if (
    Object.keys(data).length !== 4 ||
    typeof title !== 'string' ||
    !title.trim() ||
    title.length > 255 ||
    /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(title) ||
    typeof description !== 'string' ||
    !description.trim() ||
    description.length > 5000 ||
    /[\p{Cc}\p{Cf}]/u.test(description.replace(/\r?\n/g, '')) ||
    typeof sku !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(sku) ||
    typeof price !== 'number' ||
    !Number.isFinite(price) ||
    price < 0.01 ||
    price > 999999.99 ||
    Number(price.toFixed(2)) !== price
  )
    throw new DraftError(400, 'Revisá título, descripción, SKU y precio en USD con hasta dos decimales.')
  return { title: title.trim(), description: description.replace(/\r\n/g, '\n').trim(), price, sku }
}
function stockInput(data: unknown, sku: string, zeroStock: boolean): Stock {
  if (
    !isRecord(data) ||
    Object.keys(data).length !== 2 ||
    typeof data.ideaId !== 'string' ||
    !/^[a-f0-9]{12}$/.test(data.ideaId) ||
    sku !== 'ONDA-' + data.ideaId.toUpperCase() ||
    typeof data.units !== 'number' ||
    !Number.isSafeInteger(data.units) ||
    (zeroStock ? data.units !== 0 : data.units < 1 || data.units > 1000000)
  )
    throw new DraftError(400, 'Revisá la idea, el SKU y el stock inicial de prueba.')
  return { ideaId: data.ideaId, units: data.units }
}
async function resolveImages(ideaId: string, load: LoadImages) {
  const files = await load(ideaId).catch(() => [])
  if (
    !files.length ||
    files.length > 10 ||
    files.some(
      (file) =>
        file.mime !== 'image/png' ||
        !/^[a-zA-Z0-9._-]{1,128}\.png$/i.test(file.name) ||
        !Buffer.isBuffer(file.bytes) ||
        file.bytes.length > 20_000_000 ||
        !file.bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
    )
  )
    throw new DraftError(422, 'No encontramos imágenes PNG válidas para esta idea. Revisá la ficha local.')
  const images = files.map(({ name, bytes }) => ({
    name,
    size: bytes.length,
    hash: createHash('sha256').update(bytes).digest('hex'),
  }))
  return { files, images }
}
function draftInput(product: Product, inventory?: Inventory, sources?: string[]) {
  const escaped = product.description
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('\n', '<br>')
  return {
    title: product.title,
    descriptionHtml: '<p>' + escaped + '</p>',
    status: 'DRAFT',
    ...(sources
      ? {
          files: sources.map((originalSource) => ({
            contentType: 'IMAGE',
            originalSource,
            alt: product.title,
            duplicateResolutionMode: 'APPEND_UUID',
          })),
        }
      : {}),
    productOptions: [{ name: 'Title', values: [{ name: 'Default Title' }] }],
    variants: [
      {
        sku: product.sku,
        price: product.price.toFixed(2),
        // Shopify rejects unpublishing the single default variant. Product visibility is DRAFT.
        ...(inventory
          ? {
              inventoryItem: { tracked: true },
              inventoryPolicy: 'DENY',
              inventoryQuantities: [
                { locationId: inventory.location.id, name: 'available', quantity: inventory.units },
              ],
            }
          : {}),
        optionValues: [{ optionName: 'Title', name: 'Default Title' }],
      },
    ],
  }
}
async function parse(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let length = 0
  for await (const raw of req) {
    const part = Buffer.from(raw)
    length += part.length
    if (length > 32000) throw new DraftError(413, 'Producto demasiado extenso.')
    chunks.push(part)
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (isRecord(data)) return data
  } catch {
    /* invalid or empty JSON */
  }
  throw new DraftError(400, 'Solicitud de producto inválida.')
}

async function graphql<T>(auth: Account, query: string, variables: object): Promise<T> {
  if ('root' in auth) return viaCLI<T>(auth, query, variables)
  const { store, secret } = auth
  const response = await fetch('https://' + store + '/admin/api/2026-10/graphql.json', {
    method: 'POST',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': secret },
    body: JSON.stringify({ query, variables }),
  })
  if (!response.ok) throw new Error()
  const body = await response.json()
  if (!body?.data || body.errors?.length) throw new Error()
  return body.data
}
function matches(remote: RemoteProduct, variant: Variant, expected: Product) {
  return (
    remote?.status === 'DRAFT' &&
    remote.title === expected.title &&
    productId.test(remote.id) &&
    variant?.sku === expected.sku &&
    Number(variant.price) === expected.price
  )
}

async function receipt(path: string): Promise<Receipt | undefined> {
  try {
    const result = JSON.parse(await readFile(path, 'utf8'))
    if (!result?.id || !productId.test(result.id) || typeof result.digest !== 'string') throw uncertain()
    return result
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return
    throw uncertain()
  }
}

async function devLocation(auth: Account, data: Check, pinnedShop?: string): Promise<Location> {
  if (
    !('root' in auth) &&
    data.shop.plan?.partnerDevelopment !== true &&
    (!pinnedShop || pinnedShop !== data.shop.id)
  )
    throw new DraftError(
      409,
      'Las imágenes y el stock solo se pueden cargar en una tienda de desarrollo de Shopify.',
    )
  const scopes = data.currentAppInstallation.accessScopes.map((scope) => scope.handle)
  if (!scopes.includes('write_inventory') || !scopes.includes('write_files'))
    throw new DraftError(403, 'Para imágenes y stock, la aplicación necesita write_files y write_inventory.')
  type Candidate = Location & {
    isActive: boolean
    fulfillsOnlineOrders: boolean
    isFulfillmentService: boolean
  }
  const result = await graphql<{ locations: { nodes: Candidate[] } }>(auth, locationsQuery, {}).catch(() => {
    throw new DraftError(502, 'No pudimos leer las sucursales de prueba. Revisá el acceso al inventario.')
  })
  const found = result.locations?.nodes?.find(
    (loc) =>
      loc.isActive === true &&
      loc.fulfillsOnlineOrders === true &&
      loc.isFulfillmentService === false &&
      /^gid:\/\/shopify\/Location\/[1-9]\d*$/.test(loc.id) &&
      typeof loc.name === 'string' &&
      loc.name.trim(),
  )
  if (!found)
    throw new DraftError(409, 'No encontramos una sucursal de prueba activa y apta para ventas online.')
  return { id: found.id, name: found.name }
}
function fingerprint(product: Product, inventory?: Inventory) {
  return digest(inventory ? { product, inventory } : product)
}
async function requirePinnedStore(auth: Trial, shop: Check['shop']) {
  await requireTrial(auth)
  const plan = shop?.plan?.publicDisplayName
  if (
    shop?.id !== auth.shopId ||
    shop.myshopifyDomain?.toLowerCase() !== auth.store ||
    shop.plan?.partnerDevelopment !== false ||
    (plan !== 'Trial' && !(auth.allowBasic && plan === 'Basic')) ||
    shop.currencyCode !== 'USD'
  )
    throw new DraftError(409, 'Shopify no confirmó la tienda, el plan y la moneda autorizados.')
}

export async function shopifyLive(sku: string, root = resolve('.onda')): Promise<ShopifyLive> {
  if (!/^ONDA-[0-9A-F]{12}$/.test(sku)) throw new DraftError(400, 'SKU inválido.')
  const auth = await trialAccount(root)
  if (!auth) throw new DraftError(409, 'Falta vincular la tienda de Shopify o la autorización venció.')
  return readShopProduct(sku, auth, (shop) => requirePinnedStore(auth, shop))
}
export async function readShopProduct(
  sku: string,
  auth: Account,
  validate: (s: Check['shop']) => void | Promise<void>,
): Promise<ShopifyLive> {
  const { shop, productVariants } = await graphql<ShopifyLive & { shop: Check['shop'] }>(auth, liveQuery, {
    filter: 'sku:"' + sku + '"',
  }).catch(() => {
    throw new DraftError(502, 'No se pudo consultar el producto en Shopify.')
  })
  await validate(shop)
  if (
    !Array.isArray(productVariants?.nodes) ||
    productVariants.nodes.length > 2 ||
    productVariants.nodes.some((v) => v?.sku !== sku || !productId.test(v.product?.id))
  )
    throw new DraftError(409, 'Shopify no devolvió la ficha solicitada.')
  const { name, myshopifyDomain, currencyCode, plan } = shop
  return {
    shop: { name, myshopifyDomain, currencyCode, plan: { publicDisplayName: plan.publicDisplayName } },
    productVariants: {
      nodes: productVariants.nodes.map(({ sku, price, inventoryQuantity, inventoryPolicy, product }) => {
        const { id, title, description, status, handle, publishedAt, onlineStoreUrl, media } = product
        return {
          sku,
          price,
          inventoryQuantity,
          inventoryPolicy,
          product: {
            id,
            title,
            description,
            status,
            handle,
            publishedAt,
            onlineStoreUrl,
            media: { nodes: media.nodes.map(({ status }) => ({ status })) },
          },
        }
      }),
    },
  }
}
async function inspect(
  auth: Account,
  product: Product,
  file: string | undefined,
  stock?: Stock,
  images?: Inventory['images'],
) {
  const saved = file ? await receipt(file) : undefined
  const data = await graphql<Check>(auth, checkQuery, { filter: 'sku:"' + product.sku + '"' }).catch(() => {
    throw new DraftError(
      502,
      'No se pudo consultar Shopify. Verificá la conexión y los permisos de productos.',
    )
  })
  if (!data.shop?.id || data.shop.myshopifyDomain?.toLowerCase() !== auth.store)
    throw new DraftError(409, 'La tienda informada por Shopify no coincide con la configurada.')
  if ('root' in auth) {
    await requirePinnedStore(auth, data.shop)
    if (auth.allowBasic && (stock?.units !== 0 || !images?.length))
      throw new DraftError(400, 'La tienda vinculada exige imágenes y stock inicial en cero.')
  }
  if (data.shop.currencyCode !== 'USD') throw new DraftError(409, 'La tienda debe usar USD como moneda base.')
  if (!data.currentAppInstallation?.accessScopes?.some((scope) => scope.handle === 'write_products'))
    throw new DraftError(403, 'La aplicación necesita el permiso write_products para guardar un borrador.')
  const variants = data.productVariants
  if (!Array.isArray(variants?.nodes) || variants.pageInfo?.hasNextPage !== false)
    throw new DraftError(409, 'No se pudo comprobar que el SKU esté libre.')
  const inventory =
    stock && images
      ? {
          ideaId: stock.ideaId,
          units: stock.units,
          location: await devLocation(auth, data),
          images,
          ...('root' in auth ? { trial: true as const } : {}),
        }
      : undefined
  if (saved) {
    const v = variants.nodes[0]
    if (
      saved.digest !== fingerprint(product, inventory) ||
      variants.nodes.length !== 1 ||
      !v ||
      v.product?.id !== saved.id ||
      !matches(v.product, v, product)
    )
      throw new DraftError(409, 'Ya existe un registro de este SKU. Revisá el producto en Shopify.')
  } else if (variants.nodes.length)
    throw new DraftError(409, 'El SKU ya existe en Shopify. Revisalo antes de crear otro producto.')
  return { shopId: data.shop.id, reused: saved?.id, inventory }
}

// Shopify signs the uploads. Only the staged storage host receives image bytes,
// never the Admin API token. Do not accept client URLs, redirects or arbitrary headers.
function uploadURL(raw: string, store: string) {
  const url = new URL(raw)
  const host = url.hostname
  const permitted =
    ((host === store ||
      host === 'shopify-staged-uploads.storage.googleapis.com' ||
      host === 'shopify-staged-uploads.s3.amazonaws.com' ||
      host === 'shopify.s3.amazonaws.com') &&
      /^\/(?:admin\/)?tmp\//.test(url.pathname)) ||
    (host === 'storage.googleapis.com' && url.pathname.startsWith('/shopify-staged-uploads/tmp/'))
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash || !permitted)
    throw new Error('Invalid staged target')
  return url
}
async function stage(auth: Account, images: Image[]) {
  const input = images.map(({ name, mime, bytes }) => ({
    filename: name,
    mimeType: mime,
    resource: 'IMAGE',
    httpMethod: 'PUT',
    fileSize: String(bytes.length),
  }))
  const { stagedUploadsCreate: result } = await graphql<{
    stagedUploadsCreate: { userErrors: unknown[]; stagedTargets: UploadTarget[] }
  }>(auth, stageMutation, { input })
  if (
    !Array.isArray(result?.userErrors) ||
    result.userErrors.length ||
    result.stagedTargets?.length !== images.length
  )
    throw new Error('Invalid staged upload')
  const targets = result.stagedTargets.map(({ url, resourceUrl, parameters }) => {
    const headers = new Headers()
    for (const { name, value } of parameters) {
      if (
        !/^(?:content[-_]type|acl|filename|mime_type|key|x-(?:amz|goog)-[\w-]+)$/i.test(name) ||
        typeof value !== 'string' ||
        (/acl$/i.test(name) && value !== 'private')
      )
        throw new Error('Invalid upload header')
      headers.set(name, value)
    }
    return { url: uploadURL(url, auth.store), source: uploadURL(resourceUrl, auth.store).href, headers }
  })
  if (new Set(targets.map((t) => t.source)).size !== images.length) throw new Error('Duplicate target')
  for (const [i, target] of targets.entries()) {
    if ('root' in auth) await requireTrial(auth)
    const response = await fetch(target.url, {
      method: 'PUT',
      redirect: 'error',
      headers: target.headers,
      body: new Uint8Array(images[i].bytes),
      signal: AbortSignal.timeout(30000),
    })
    if (!response.ok) throw new Error('Image upload rejected')
  }
  return targets.map((t) => t.source)
}

async function verifyInventory(auth: Account, id: string, product: Product, inventory: Inventory) {
  // Media processing is asynchronous. Retry reads only. A receipt already
  // exists at this point, so a follow-up review cannot duplicate the product.
  for (const delay of [0, 600, 1200, 2000, 3000, 4000]) {
    if (delay) await sleep(delay)
    const { product: p } = await graphql<Verification>(auth, verifyQuery, {
      id,
      location: inventory.location.id,
    }).catch(() => {
      throw uncertain()
    })
    const variant = p?.variants?.nodes?.[0]
    if (
      !p ||
      p.id !== id ||
      p.publishedAt !== null ||
      p.variants?.nodes?.length !== 1 ||
      !matches(p, variant, product)
    )
      throw uncertain()
    const item = variant.inventoryItem
    const level = item?.inventoryLevel
    const media = p.media?.nodes
    if (!Array.isArray(media) || media.some((m) => m.status === 'FAILED' || m.mediaContentType !== 'IMAGE'))
      throw uncertain()
    if (
      item?.tracked === true &&
      level?.location?.id === inventory.location.id &&
      level.quantities?.some((q) => q.name === 'available' && q.quantity === inventory.units) &&
      media.length === inventory.images.length &&
      media.every((m) => m.id && m.status === 'READY') &&
      new Set(media.map((m) => m.id)).size === media.length
    )
      return
  }
  throw new DraftError(
    409,
    'Shopify creó el borrador pero todavía no confirmó las imágenes y el stock. Revisá el SKU en Shopify.',
    true,
  )
}
async function create(auth: Account, review: Review, files: Image[], env: NodeJS.ProcessEnv, root?: string) {
  const { file, product, inventory } = review
  // A durable, exclusive marker precedes the first write. Unknown productSet
  // outcomes stay locked even after a restart.
  const hash = fingerprint(product, inventory)
  await writeFile(file, JSON.stringify({ digest: hash }), { mode: 0o600, flag: 'wx' }).catch(() => {
    throw uncertain()
  })
  let sources: string[] | undefined
  if (inventory) {
    try {
      sources = await stage(auth, files)
      const check = await inspect(auth, product, undefined, inventory, inventory.images)
      if (
        check.shopId !== review.shopId ||
        !isDeepStrictEqual(check.inventory, inventory) ||
        review.expires <= Date.now() ||
        !isDeepStrictEqual(auth, await configured(env, root))
      )
        throw expired()
    } catch (error) {
      // Only temporary upload targets may exist. Product creation was not attempted.
      await unlink(file).catch(() => {
        throw uncertain()
      })
      if (error instanceof DraftError) throw error
      throw new DraftError(
        422,
        'Falló la carga temporal de imágenes. No se creó el producto. Revisá el permiso write_files.',
      )
    }
  }
  const data = await graphql<Create>(auth, mutation, {
    input: draftInput(product, inventory, sources),
  }).catch(() => {
    throw uncertain()
  })
  const result = data.productSet
  if (!Array.isArray(result?.userErrors)) throw uncertain()
  if (result.userErrors.length && result.product === null) {
    await unlink(file).catch(() => {
      throw uncertain()
    })
    throw new DraftError(
      422,
      'Shopify rechazó el borrador. Revisá el SKU, el contenido y los permisos de creación.',
    )
  }
  const p = result.product
  if (
    !p ||
    result.userErrors.length ||
    p.variants?.nodes?.length !== 1 ||
    !matches(p, p.variants.nodes[0], product)
  )
    throw uncertain()
  const tmp = file + '.' + randomBytes(12).toString('hex') + '.tmp'
  try {
    await writeFile(tmp, JSON.stringify({ digest: hash, id: p.id }), { mode: 0o600, flag: 'wx' })
    await rename(tmp, file)
  } catch {
    throw uncertain()
  }
  return p.id
}

export function shopifyDraftRoutes(
  send: Send,
  dir = '.onda/shopify-draft',
  env: NodeJS.ProcessEnv = process.env,
  load: LoadImages = async (id) => (await import('./product-images.ts')).productImages(id),
  trialRoot: string | undefined = env === process.env ? resolve('.onda') : undefined,
) {
  const reviews = new Map<string, Review>()
  const base = '/api/shopify-draft'
  return async function route(req: IncomingMessage, res: ServerResponse, url: URL) {
    res.setHeader('Cache-Control', 'no-store')
    try {
      const auth = await configured(env, trialRoot)
      const path = url.pathname
      if (path === base && req.method === 'GET')
        return send(res, {
          configured: !!auth,
          store: auth?.store ?? '',
          ...(auth && 'root' in auth ? { trial: true } : {}),
          ...(auth && 'root' in auth && auth.allowBasic ? { zeroStock: true } : {}),
        })
      const preview = /^\/api\/shopify-draft\/image\/([a-f0-9]{12})\/(\d)\/([a-f0-9]{64})$/.exec(path)
      if (req.method === 'GET' && preview) {
        const [, ideaId, index, hash] = preview
        const valid =
          auth &&
          [...reviews.values()].some(
            (r) =>
              r.expires > Date.now() &&
              r.inventory?.ideaId === ideaId &&
              r.inventory.images[Number(index)]?.hash === hash &&
              r.credentials === digest(auth),
          )
        if (!valid) return send(res, { error: 'Vista previa vencida.' }, 404)
        const { images, files } = await resolveImages(ideaId, load)
        if (images[Number(index)]?.hash !== hash) return send(res, { error: 'La imagen cambió.' }, 409)
        res.setHeader('Content-Type', 'image/png')
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
        res.end(files[Number(index)].bytes)
        return
      }
      if (path !== base + '/review' && path !== base + '/create')
        return send(res, { error: 'Ruta de Shopify desconocida.' }, 404)
      if (req.method !== 'POST') return send(res, { error: 'Método no permitido.' }, 405)
      if (
        !req.headers.host ||
        req.headers.origin !== 'http://' + req.headers.host ||
        req.headers['x-onda-store'] !== '1' ||
        req.headers['content-type'] !== 'application/json'
      )
        throw new DraftError(403, 'Origen o cabeceras inválidos.')
      if (!auth)
        throw new DraftError(409, 'Configurá SHOPIFY_STORE y SHOPIFY_ADMIN_TOKEN en el servidor local.')
      const input = await parse(req)
      const credentials = digest(auth)
      if (path === base + '/review') {
        const { inventory: raw, ...fields } = input
        const product = productInput(fields)
        const zeroStock = 'root' in auth && auth.allowBasic === true
        const stock = raw === undefined && !zeroStock ? undefined : stockInput(raw, product.sku, zeroStock)
        const assets = stock ? await resolveImages(stock.ideaId, load) : undefined
        const file = join(dir, digest([auth.store, product.sku.toLowerCase()]) + '.json')
        const { shopId, inventory } = await inspect(auth, product, file, stock, assets?.images)
        for (const [token, review] of reviews)
          if (review.expires <= Date.now() || review.file === file) reviews.delete(token)
        const expires = Math.min(Date.now() + 600000, 'root' in auth ? auth.expiresAt : Infinity)
        const token = randomBytes(32).toString('hex')
        reviews.set(token, {
          product: structuredClone(product),
          inventory: structuredClone(inventory),
          file,
          shopId,
          credentials,
          expires,
        })
        return send(res, {
          token,
          expires,
          store: auth.store,
          currency: 'USD',
          status: 'DRAFT',
          product,
          ...(inventory ? { inventory } : {}),
        })
      }
      if (typeof input.token !== 'string') throw expired()
      const review = reviews.get(input.token)
      reviews.delete(input.token)
      if (
        !review ||
        review.expires <= Date.now() ||
        credentials !== review.credentials ||
        input.confirm !== true ||
        Object.keys(input).length !== (review.inventory ? 5 : 3) ||
        !isDeepStrictEqual(input.inventory, review.inventory) ||
        (review.inventory && input.confirmMedia !== true) ||
        !isDeepStrictEqual(input.product, review.product)
      )
        throw expired()
      const { product, file, inventory } = review
      const assets = inventory ? await resolveImages(inventory.ideaId, load) : undefined
      const check = await inspect(auth, product, file, inventory, assets?.images)
      if (
        check.shopId !== review.shopId ||
        !isDeepStrictEqual(check.inventory, inventory) ||
        review.expires <= Date.now() ||
        !isDeepStrictEqual(auth, await configured(env, trialRoot))
      )
        throw expired()
      await mkdir(dir, { recursive: true, mode: 0o700 })
      const id = check.reused ?? (await create(auth, review, assets?.files ?? [], env, trialRoot))
      if (inventory) {
        await verifyInventory(auth, id, product, inventory)
        await saveShopProof(
          {
            store: auth.store,
            productId: productId.exec(id)![1],
            product,
            units: inventory.units,
            ideaId: inventory.ideaId,
            images: inventory.images.length,
          },
          dir,
        ).catch(() => {})
      }
      return send(res, {
        id,
        url: 'https://' + auth.store + '/admin/products/' + productId.exec(id)![1],
        store: auth.store,
        status: 'DRAFT',
        reused: !!check.reused,
        ...(inventory ? { inventory } : {}),
      })
    } catch (e) {
      if (e instanceof DraftError)
        return send(res, { error: e.message, ...(e.uncertain ? { uncertain: true } : {}) }, e.status)
      return send(res, { error: 'No se pudo verificar el producto de Shopify.' }, 502)
    }
  }
}

export {
  DraftError,
  checkQuery,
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
}
export type { Inventory, Product, Create, Check }
