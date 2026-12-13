import { mkdir, open } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'
import type { CatalogEntry, PilotPlan, PilotShop, PilotOrder } from '../src/commerce.ts'

type Send = (response: ServerResponse, data: unknown, status?: number) => void
type Cart = Pick<PilotOrder, 'key' | 'qty' | 'channel' | 'medium'>
type Campaign = Required<Pick<PilotPlan, 'channel' | 'hook' | 'creators' | 'fee' | 'demand'>>
export type PilotEngine = {
  sync(shop: PilotShop, write: boolean): Promise<CatalogEntry | undefined>
  image(id: string, index: number): Promise<Buffer | undefined>
}
type GetEngine = () => Promise<PilotEngine>
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const plans = [
  'ideaId',
  'listing',
  'price',
  'units',
  'channel',
  'hook',
  'creators',
  'fee',
  'vendor',
  'source',
  'purchase',
  'stockCost',
  'variable',
  'overhead',
  'leadDays',
  'minLot',
  'costNote',
]
const listingFields = ['brand', 'title', 'tagline', 'description', 'benefits', 'includes', 'category', 'sku']
const channels = ['tiktok', 'instagram', 'youtube']

class PilotError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
function exact(value: unknown, fields: string[], optional: string[] = []): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).every((k) => fields.includes(k) || optional.includes(k)) &&
    fields.every((k) => Object.hasOwn(value, k))
  )
}
function text(value: unknown, max: number) {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= max &&
    !/[<>@\p{Cc}\p{Cf}\u2028\u2029]|https?:\/\//iu.test(value) &&
    !/\b\d{10,}\b|(?:\(\d{3}\)\s*|\b\d{3}[ .-])\d{3}[ .-]\d{4}\b|\b(?:\d[ -]?){12,18}\d\b/.test(value)
  )
}
function integer(x: unknown, min = 0, max = 1_000_000): x is number {
  return typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max
}
function amount(x: unknown, precision = 6) {
  return (
    typeof x === 'number' &&
    Number.isFinite(x) &&
    x >= 0 &&
    x <= 1_000_000_000 &&
    Number(x.toFixed(precision)) === x
  )
}
function validCreative(value: Record<string, unknown>) {
  return (
    typeof value.channel === 'string' &&
    channels.includes(value.channel) &&
    text(value.hook, 500) &&
    integer(value.creators, 0, 10000) &&
    amount(value.fee) &&
    (value.demand === undefined ||
      value.demand === 'ugc' ||
      value.demand === 'test' ||
      value.demand === 'scale')
  )
}
function validCampaign(value: unknown): value is Campaign {
  return exact(value, ['channel', 'hook', 'creators', 'fee', 'demand']) && validCreative(value)
}
function validPlan(value: unknown): value is PilotPlan {
  if (!exact(value, plans, ['cac', 'demand']) || !exact(value.listing, listingFields)) return false
  const d = value.listing
  return (
    typeof value.ideaId === 'string' &&
    /^[0-9a-f]{12}$/.test(value.ideaId) &&
    text(d.brand, 80) &&
    text(d.title, 180) &&
    text(d.tagline, 400) &&
    text(d.description, 2400) &&
    text(d.includes, 800) &&
    text(d.category, 120) &&
    typeof d.sku === 'string' &&
    /^[a-z\d][a-z\d._-]{0,79}$/i.test(d.sku) &&
    Array.isArray(d.benefits) &&
    d.benefits.length === 3 &&
    d.benefits.every((x) => text(x, 320)) &&
    validCreative(value) &&
    (value.cac === undefined || amount(value.cac)) &&
    typeof value.source === 'string' &&
    ['catalog', 'quote', 'project', 'estimate'].includes(value.source) &&
    text(value.vendor, 180) &&
    text(value.costNote, 1000) &&
    typeof value.price === 'number' &&
    value.price > 0 &&
    value.price <= 1_000_000 &&
    amount(value.price, 2) &&
    integer(value.units, 1) &&
    integer(value.leadDays, 0, 3650) &&
    integer(value.minLot, 0, 10_000_000) &&
    [value.purchase, value.stockCost, value.variable, value.overhead].every((x) => amount(x))
  )
}

async function parse(req: IncomingMessage): Promise<unknown> {
  let size = 0
  const bytes: Buffer[] = []
  for await (const chunk of req) {
    const data = Buffer.from(chunk)
    size += data.length
    if (size > 32768) throw new PilotError(413, 'Los datos de la tienda son demasiado extensos.')
    bytes.push(data)
  }
  try {
    return JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(Buffer.concat(bytes)))
  } catch {
    throw new PilotError(400, 'El formato de la solicitud no es válido.')
  }
}

// Do not let another synchronous SQLite operation block the event loop while a
// transaction awaits Vendure. Reads, images and writes share a queue per database.
const pending = new Map<string, Promise<void>>()
function serialized<T>(dir: string, task: () => Promise<T>) {
  const db = resolve(dir)
  const run = (pending.get(db) ?? Promise.resolve()).then(task)
  const done = run.then(
    () => {},
    () => {},
  )
  pending.set(db, done)
  return run.finally(() => {
    if (pending.get(db) === done) pending.delete(db)
  })
}
type Action = { create: PilotPlan } | { cart: Cart } | { read: true } | { campaign: Campaign }
async function transact(dir: string, id: string, action: Action, getEngine?: GetEngine): Promise<PilotShop> {
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const path = join(dir, 'shops.db')
  // Pre-create with private permissions instead of inheriting the process umask.
  const handle = await open(path, 'a', 0o600)
  await handle.close()
  const db = new DatabaseSync(path, { timeout: 10000 })
  try {
    // Take the write lock before checking stock, even when another Onda process shares this folder.
    db.exec('BEGIN IMMEDIATE')
    db.exec(`CREATE TABLE IF NOT EXISTS shops (
      id TEXT PRIMARY KEY, created TEXT NOT NULL, plan TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS campaigns (
      shop TEXT PRIMARY KEY REFERENCES shops(id), creative TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS orders (
      shop TEXT REFERENCES shops(id), key TEXT NOT NULL, number INTEGER NOT NULL,
      qty INTEGER NOT NULL CHECK (qty > 0), channel TEXT NOT NULL, date TEXT NOT NULL,
      medium TEXT CHECK (medium IS NULL OR (medium IN ('ugc','paid_social') AND channel <> 'direct')),
      PRIMARY KEY (shop, key), UNIQUE (shop, number)
    ) STRICT;`)
    if (
      !db
        .prepare('PRAGMA table_info(orders)')
        .all()
        .some((c) => c.name === 'medium')
    ) {
      db.exec(
        "ALTER TABLE orders ADD COLUMN medium TEXT CHECK (medium IS NULL OR (medium IN ('ugc','paid_social') AND channel <> 'direct'))",
      )
    }
    const saved = db.prepare('SELECT plan, created FROM shops WHERE id=?').get(id)
    const stamp = new Date().toISOString()
    let plan: PilotPlan, created: string
    if (saved) {
      const parsed: unknown = JSON.parse(String(saved.plan))
      if (!validPlan(parsed)) throw new PilotError(500, 'Los datos guardados de la tienda no son válidos.')
      plan = parsed
      created = String(saved.created)
      if ('create' in action && !isDeepStrictEqual(plan, action.create))
        throw new PilotError(409, 'Esta clave ya identifica otra tienda. Revisá la selección.')
    } else {
      if (!('create' in action)) throw new PilotError(404, 'No encontramos esta tienda de prueba.')
      plan = action.create
      created = stamp
      db.prepare('INSERT INTO shops(id, created, plan) VALUES (?, ?, ?)').run(
        id,
        created,
        JSON.stringify(plan),
      )
    }
    // Do not mutate the creation payload. Its original idempotency key remains
    // valid even if the campaign changes before the first sale.
    const savedCampaign = db.prepare('SELECT creative FROM campaigns WHERE shop=?').get(id)
    if (savedCampaign) {
      const creative: unknown = JSON.parse(String(savedCampaign.creative))
      if (!validCampaign(creative)) throw new PilotError(500, 'La campaña guardada no es válida.')
      plan = { ...plan, ...creative }
    }
    const cents = Math.round(plan.price * 100)
    const rows = db
      .prepare('SELECT key, number, qty, channel, date, medium FROM orders WHERE shop=? ORDER BY number')
      .all(id)
    const orders: PilotOrder[] = rows.map((row) => ({
      key: String(row.key),
      number: Number(row.number),
      qty: Number(row.qty),
      channel: row.channel as PilotOrder['channel'],
      ...(row.medium === null ? {} : { medium: row.medium as PilotOrder['medium'] }),
      total: (cents * Number(row.qty)) / 100,
      date: String(row.date),
    }))
    if ('campaign' in action) {
      if (orders.length)
        throw new PilotError(
          409,
          'Ya hay pedidos en esta tienda. Creá otra para probar una campaña diferente.',
        )
      db.prepare(
        `INSERT INTO campaigns(shop,creative) VALUES (?,?)
        ON CONFLICT(shop) DO UPDATE SET creative=excluded.creative`,
      ).run(id, JSON.stringify(action.campaign))
      plan = { ...plan, ...action.campaign }
    }
    if ('cart' in action) {
      const { key, qty, channel, medium } = action.cart
      if (channel !== 'direct' && channel !== plan.channel)
        throw new PilotError(400, 'El canal no corresponde a esta campaña.')
      const prior = orders.find((o) => o.key === key)
      if (prior) {
        if (prior.qty !== qty || prior.channel !== channel || prior.medium !== medium)
          throw new PilotError(409, 'Esta clave ya se usó para otro pedido.')
      } else {
        const left = plan.units - orders.reduce((n, row) => n + row.qty, 0)
        if (qty > left)
          throw new PilotError(409, 'El pedido supera las unidades disponibles. Actualizá la tienda.')
        const number = 1001 + orders.length
        db.prepare('INSERT INTO orders(shop,key,number,qty,channel,date,medium) VALUES(?,?,?,?,?,?,?)').run(
          id,
          key,
          number,
          qty,
          channel,
          stamp,
          medium ?? null,
        )
        orders.push({ ...action.cart, number, total: (cents * qty) / 100, date: stamp })
      }
    }
    const shop: PilotShop = { id, plan, created, orders }
    if (getEngine) {
      try {
        const write = !('read' in action)
        const catalog = await (await getEngine()).sync(shop, write)
        if (write && !catalog) throw Error('Missing product')
        if (catalog) shop.catalog = catalog
      } catch {
        throw new PilotError(
          502,
          'No se pudo verificar la ficha y el stock en Vendure. Reintentá la operación.',
        )
      }
    }
    db.exec('COMMIT')
    return shop
  } finally {
    // Closing also rolls back a failed transaction.
    db.close()
  }
}

export function pilotRoutes(json: Send, dir = '.onda/pilots', getEngine?: GetEngine) {
  const run = (id: string, action: Action) => serialized(dir, () => transact(dir, id, action, getEngine))
  return async (req: IncomingMessage, res: ServerResponse, url: URL) => {
    try {
      const create = url.pathname === '/api/pilots'
      const match = url.pathname.match(
        /^\/api\/pilots\/([^/]+)(?:\/(orders|campaign|images\/(0|[1-9]\d{0,3})))?$/,
      )
      if (!create && (!match || !uuid.test(match[1])))
        throw new PilotError(404, 'Ruta de tienda desconocida.')
      const id = match?.[1].toLowerCase() ?? ''
      const write = create || match?.[2] === 'orders' || match?.[2] === 'campaign'
      if (req.method !== (write ? 'POST' : 'GET')) throw new PilotError(405, 'Método no admitido.')
      const { host, origin } = req.headers
      if (!host || ((write || origin !== undefined) && origin !== 'http://' + host))
        throw new PilotError(403, 'Origen no admitido.')
      if (match?.[3] !== undefined) {
        const index = Number(match[3])
        const image = getEngine && (await serialized(dir, async () => (await getEngine()).image(id, index)))
        if (!image) throw new PilotError(404, 'No encontramos la imagen de este producto.')
        res
          .writeHead(200, {
            'Content-Type': 'image/png',
            'Content-Length': image.length,
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
          })
          .end(image)
        return
      }
      if (!write) return json(res, await run(id, { read: true }))
      if (req.headers['x-onda-store'] !== '1')
        throw new PilotError(403, 'Falta la confirmación de la aplicación.')
      if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] ?? ''))
        throw new PilotError(415, 'Se requiere JSON.')
      const input = await parse(req)
      if (match?.[2] === 'campaign') {
        if (!validCampaign(input))
          throw new PilotError(400, 'Revisá el canal, el guion y el presupuesto de la campaña.')
        return json(res, await run(id, { campaign: input }))
      }
      if (
        !exact(input, create ? ['key', 'plan'] : ['key', 'qty', 'channel'], create ? [] : ['medium']) ||
        typeof input.key !== 'string' ||
        !uuid.test(input.key)
      )
        throw new PilotError(400, 'Los datos de la solicitud no son válidos.')
      const key = input.key.toLowerCase()
      if (create) {
        if (!validPlan(input.plan))
          throw new PilotError(
            400,
            'Revisá la ficha, las cantidades y los costos. Evitá HTML y datos personales.',
          )
        return json(res, await run(key, { create: input.plan }))
      }
      if (
        !integer(input.qty, 1) ||
        typeof input.channel !== 'string' ||
        ![...channels, 'direct'].includes(input.channel) ||
        (input.medium !== undefined &&
          (input.channel === 'direct' || (input.medium !== 'ugc' && input.medium !== 'paid_social')))
      )
        throw new PilotError(400, 'Revisá la cantidad y el canal de venta.')
      const cart: Cart = { key, qty: input.qty, channel: input.channel as PilotOrder['channel'] }
      if (input.medium !== undefined) cart.medium = input.medium
      return json(res, await run(id, { cart }))
    } catch (error) {
      if (error instanceof PilotError) return json(res, { error: error.message }, error.status)
      return json(res, { error: 'No se pudo abrir o guardar la tienda local.' }, 500)
    }
  }
}
