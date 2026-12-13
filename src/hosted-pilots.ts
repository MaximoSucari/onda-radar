import report from '../data/ultimo-informe.json' with { type: 'json' }
import archive from '../data/archivo-usa.json' with { type: 'json' }
import { catalog as markets } from './markets.ts'
import { networks } from './campaign.ts'
import {
  campaignPath,
  shopPath,
  shopProduct,
  totals,
  type CatalogEntry,
  type PilotOrder,
  type PilotPlan,
  type PilotShop,
} from './commerce.ts'

// Static deployments have no account, shared database or HTTP writes. The
// listing, campaign override and test orders share a single atomic storage key.
const prefix = 'onda:hosted-pilots:v1:'
// Persisted stores can refer to IDs from earlier versions of the public catalog.
const ideas = new Set([...report.ideas, ...archive.ideas, ...markets].map((idea) => idea.id))
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const campaignFields = ['channel', 'hook', 'creators', 'fee', 'demand']
const planFields = [
  'ideaId',
  'listing',
  'price',
  'units',
  'vendor',
  'source',
  'purchase',
  'stockCost',
  'variable',
  'overhead',
  'leadDays',
  'minLot',
  'costNote',
  ...campaignFields.slice(0, 4),
]
const listingFields = ['brand', 'title', 'tagline', 'description', 'benefits', 'includes', 'category', 'sku']
type Campaign = Required<Pick<PilotPlan, 'channel' | 'hook' | 'creators' | 'fee' | 'demand'>>
type Cart = Pick<PilotOrder, 'key' | 'qty' | 'channel' | 'medium'>
type Saved = { initial: PilotPlan; created: string; campaign?: Campaign; orders: PilotOrder[] }
type Action =
  { create: PilotPlan } | { campaign: Campaign } | { order: Cart } | { read: true } | { image: number }

function exact(v: unknown, keys: string[], extra: string[] = []): v is Record<string, unknown> {
  return (
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    keys.every((k) => Object.hasOwn(v, k)) &&
    Object.keys(v).every((k) => keys.includes(k) || extra.includes(k))
  )
}
function text(v: unknown, n: number) {
  return (
    typeof v === 'string' &&
    !!v.trim() &&
    v.length <= n &&
    !/[<>@\p{Cc}\p{Cf}\u2028\u2029]|https?:\/\//iu.test(v) &&
    !/\b\d{10,}\b|(?:\(\d{3}\)\s*|\b\d{3}[ .-])\d{3}[ .-]\d{4}\b|\b(?:\d[ -]?){12,18}\d\b/.test(v)
  )
}
function count(v: unknown, min = 0, max = 1_000_000): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max
}
function amount(v: unknown, places = 6): v is number {
  return typeof v === 'number' && v >= 0 && v <= 1e9 && Number(v.toFixed(places)) === v
}
function creative(v: Record<string, unknown>) {
  return (
    typeof v.channel === 'string' &&
    Object.hasOwn(networks, v.channel) &&
    text(v.hook, 500) &&
    count(v.creators, 0, 10000) &&
    amount(v.fee) &&
    (v.demand === undefined || v.demand === 'ugc' || v.demand === 'test' || v.demand === 'scale')
  )
}
function validCampaign(v: unknown): v is Campaign {
  return exact(v, campaignFields) && creative(v)
}
function validPlan(v: unknown): v is PilotPlan {
  if (!exact(v, planFields, ['cac', 'demand']) || !exact(v.listing, listingFields)) return false
  const l = v.listing
  return (
    typeof v.ideaId === 'string' &&
    ideas.has(v.ideaId) &&
    creative(v) &&
    amount(v.price, 2) &&
    v.price > 0 &&
    v.price <= 1e6 &&
    count(v.units, 1) &&
    count(v.leadDays, 0, 3650) &&
    count(v.minLot, 0, 1e7) &&
    text(v.vendor, 180) &&
    text(v.costNote, 1000) &&
    typeof v.source === 'string' &&
    ['catalog', 'quote', 'project', 'estimate'].includes(v.source) &&
    [v.purchase, v.stockCost, v.variable, v.overhead, v.cac ?? 0].every((n) => amount(n)) &&
    v.cac !== null &&
    text(l.brand, 80) &&
    text(l.title, 180) &&
    text(l.tagline, 400) &&
    text(l.description, 2400) &&
    text(l.includes, 800) &&
    text(l.category, 120) &&
    typeof l.sku === 'string' &&
    /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(l.sku) &&
    Array.isArray(l.benefits) &&
    l.benefits.length === 3 &&
    l.benefits.every((b) => text(b, 320))
  )
}
function validCart(v: Record<string, unknown>): boolean {
  return (
    typeof v.key === 'string' &&
    uuid.test(v.key) &&
    count(v.qty, 1) &&
    (v.channel === 'direct'
      ? v.medium === undefined
      : typeof v.channel === 'string' &&
        Object.hasOwn(networks, v.channel) &&
        (v.medium === undefined || v.medium === 'ugc' || v.medium === 'paid_social'))
  )
}
function attributed(shop: PilotShop, cart: Cart) {
  if (cart.channel === 'direct') return cart.medium === undefined
  if (cart.channel !== shop.plan.channel) return false
  const location = globalThis.location
  if (!location) return true
  const actual = new URLSearchParams(location.search)
  if (actual.get('store') !== shop.id) return false
  const expected = new URL(
    cart.medium ? campaignPath(shop, cart.medium) : shopPath(shop, true),
    location.origin,
  ).searchParams
  return ['utm_source', 'utm_campaign', 'utm_content', 'utm_medium'].every(
    (k) => actual.get(k) === expected.get(k),
  )
}
function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } })
}
function error(status: number, message: string) {
  return json({ error: message }, status)
}
function catalog(shop: PilotShop): CatalogEntry {
  const id = 'local-' + shop.id
  return {
    engine: 'Browser',
    productId: id,
    variantId: id + '-1',
    channel: 'browser-' + shop.id,
    ...shopProduct(shop.plan),
    available: totals(shop).remaining,
    enabled: false,
    images: [0, 1].map((i) => '/demo-assets/' + shop.plan.ideaId + '/' + i + '.png'),
  }
}
function fingerprint(plan: PilotPlan) {
  // Compare a canonical plan, independently of object key order.
  return JSON.stringify(plan, [...planFields, 'cac', 'demand', ...listingFields])
}
const orderTotal = (price: number, qty: number) => (Math.round(price * 100) * qty) / 100
function read(key: string): Saved | undefined {
  const raw = localStorage.getItem(key)
  if (raw === null) return
  const data: unknown = JSON.parse(raw)
  if (
    !exact(data, ['created', 'initial', 'orders'], ['campaign']) ||
    !validPlan(data.initial) ||
    typeof data.created !== 'string' ||
    !Number.isFinite(Date.parse(data.created)) ||
    (data.campaign !== undefined && !validCampaign(data.campaign)) ||
    !Array.isArray(data.orders)
  )
    throw Error()
  const ids = new Set<string>()
  let left = data.initial.units
  for (const [i, o] of data.orders.entries()) {
    if (
      !exact(o, ['key', 'qty', 'channel', 'number', 'total', 'date'], ['medium']) ||
      !validCart(o) ||
      typeof o.key !== 'string' ||
      ids.has(o.key) ||
      !count(o.qty, 1, left) ||
      (o.channel !== 'direct' && o.channel !== (data.campaign ?? data.initial).channel) ||
      o.number !== i + 1001 ||
      o.total !== orderTotal(data.initial.price, o.qty) ||
      typeof o.date !== 'string' ||
      !Number.isFinite(Date.parse(o.date))
    )
      throw Error()
    ids.add(o.key)
    left -= o.qty
  }
  return data as Saved
}
function transact(url: URL, id: string, action: Action): Response {
  const key = prefix + id
  let saved = read(key)
  let dirty = false
  if (!saved) {
    if (!('create' in action))
      return error(404, 'Esta tienda de prueba solo se abre en el navegador donde se creó.')
    saved = { created: new Date().toISOString(), initial: action.create, orders: [] }
    dirty = true
  } else if ('create' in action && fingerprint(saved.initial) !== fingerprint(action.create)) {
    return error(409, 'Esta clave ya identifica otra tienda.')
  }
  if ('campaign' in action) {
    if (saved.orders.length)
      return error(409, 'La tienda ya tiene pedidos. Creá otra para probar una campaña diferente.')
    saved.campaign = action.campaign
    dirty = true
  }
  const shop: PilotShop = {
    id,
    created: saved.created,
    plan: { ...saved.initial, ...saved.campaign },
    orders: saved.orders,
  }
  if ('order' in action) {
    const o = action.order
    if (!attributed(shop, o)) return error(400, 'El canal o el enlace no corresponden a esta campaña.')
    const prior = shop.orders.find((x) => x.key === o.key)
    if (prior) {
      if (prior.qty !== o.qty || prior.channel !== o.channel || prior.medium !== o.medium)
        return error(409, 'Esta clave ya identifica otro pedido.')
    } else {
      if (o.qty > totals(shop).remaining) return error(409, 'El pedido supera el stock disponible.')
      shop.orders.push({
        ...o,
        number: 1001 + shop.orders.length,
        date: new Date().toISOString(),
        total: orderTotal(shop.plan.price, o.qty),
      })
      dirty = true
    }
  }
  shop.catalog = catalog(shop)
  if ('image' in action) {
    const src = shop.catalog.images[action.image]
    return src ? Response.redirect(new URL(src, url), 307) : error(404, 'Imagen no disponible.')
  }
  if (dirty) localStorage.setItem(key, JSON.stringify(saved))
  return json(shop)
}

export async function hostedPilots(url: URL, init: RequestInit = {}): Promise<Response> {
  const create = url.pathname === '/api/pilots'
  const path = url.pathname.match(/^\/api\/pilots\/([^/]+)(?:\/(orders|campaign|images\/(0|[1-9]\d{0,3})))?$/)
  if (!create && (!path || !uuid.test(path[1]))) return error(404, 'Ruta de tienda desconocida.')
  const write = create || path?.[2] === 'orders' || path?.[2] === 'campaign'
  if ((init.method ?? 'GET').toUpperCase() !== (write ? 'POST' : 'GET'))
    return error(405, 'Método no admitido.')
  const headers = new Headers(init.headers)
  if (
    (globalThis.location && url.origin !== location.origin) ||
    (headers.has('origin') && headers.get('origin') !== url.origin)
  )
    return error(403, 'Origen no admitido.')
  let id = path?.[1].toLowerCase() ?? ''
  let action: Action = path?.[3] !== undefined ? { image: Number(path[3]) } : { read: true }
  if (write) {
    if (headers.get('x-onda-store') !== '1') return error(403, 'Falta la confirmación de la aplicación.')
    if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(headers.get('content-type') ?? ''))
      return error(415, 'Se requiere JSON.')
    let input: unknown
    try {
      const bytes = await new Response(init.body).arrayBuffer()
      if (bytes.byteLength > 32768) return error(413, 'La solicitud es demasiado extensa.')
      input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    } catch {
      return error(400, 'La solicitud no es válida.')
    }
    if (create) {
      if (
        !exact(input, ['key', 'plan']) ||
        typeof input.key !== 'string' ||
        !uuid.test(input.key) ||
        !validPlan(input.plan)
      )
        return error(400, 'Revisá los datos del producto y la cantidad inicial.')
      id = input.key.toLowerCase()
      action = { create: input.plan }
    } else if (path?.[2] === 'campaign') {
      if (!validCampaign(input)) return error(400, 'Revisá los datos de la campaña.')
      action = { campaign: input }
    } else {
      if (!exact(input, ['key', 'qty', 'channel'], ['medium']) || !validCart(input))
        return error(400, 'Revisá la cantidad y el canal.')
      const order = input as Cart
      action = { order: { ...order, key: order.key.toLowerCase() } }
    }
  }
  // The entire read/modify/write section is synchronous even on browsers without
  // Web Locks. With Web Locks, separate tabs also serialize access to one shop.
  const run = () => transact(url, id, action)
  try {
    const locks = globalThis.navigator?.locks
    return locks ? await locks.request(prefix + id, run) : run()
  } catch (e) {
    if (e instanceof DOMException && e.name === 'QuotaExceededError')
      return error(507, 'Falta espacio en el navegador. El pedido no se guardó.')
    return error(500, 'No se pudo leer o guardar la tienda. Revisá el almacenamiento del navegador.')
  }
}
