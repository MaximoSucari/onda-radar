import { marketEntry, merchantPath } from './markets.ts'
import { api } from './api.ts'
import type { StoreCopy } from './store-copy.ts'
import type { Network } from './campaign.ts'
import { estimate, type Vendor, type Inputs } from './supply.ts'
import type { Opportunity } from './research.ts'
import type { Project } from './engine.ts'
import { preview } from './assumptions.ts'

export type PilotPlan = {
  ideaId: string
  listing: StoreCopy
  price: number
  units: number
  channel: Network
  hook: string
  creators: number
  fee: number
  vendor: string
  source: 'catalog' | 'project' | 'quote' | 'estimate'
  purchase: number
  stockCost: number
  variable: number
  overhead: number
  leadDays: number
  minLot: number
  costNote: string
  cac?: number
  demand?: 'ugc' | 'test' | 'scale'
}
export type PilotOrder = {
  key: string
  number: number
  qty: number
  channel: Network | 'direct'
  total: number
  date: string
  medium?: 'ugc' | 'paid_social'
}
export type CatalogEntry = {
  engine: 'Vendure' | 'Browser'
  channel: string
  productId: string
  variantId: string
  title: string
  description: string
  sku: string
  price: number
  available: number
  images: string[]
  enabled: false
}
export type PilotShop = {
  id: string
  plan: PilotPlan
  created: string
  orders: PilotOrder[]
  catalog?: CatalogEntry
}
export const flagship = '8bad003c3674'
export const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
export const money = (n: number) => 'USD ' + n.toLocaleString('es-AR', { maximumFractionDigits: 2 })
export const dollars = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
export const shopPath = (s: PilotShop, tagged = false) =>
  '/?store=' + s.id + (tagged ? '&utm_source=' + s.plan.channel + '&utm_campaign=' + s.plan.ideaId : '')
export const dashboardPath = (id: string) => '/?sales=' + id
export const campaignPath = (
  s: PilotShop,
  medium: 'ugc' | 'paid_social' = s.plan.demand === 'ugc' ? 'ugc' : 'paid_social',
) => shopPath(s, true) + '&utm_medium=' + medium + '&utm_content=' + s.id
export const shopIndex = 'onda:local-shops:v1'
export function savedShops(): {
  id: string
  title: string
  price: number
  ideaId: string
  brand: string
  created: string
}[] {
  try {
    const items = JSON.parse(localStorage.getItem(shopIndex) ?? '[]')
    return Array.isArray(items) ? items : []
  } catch {
    return []
  }
}
export function rememberShop(s: PilotShop) {
  const {
    id,
    created,
    plan: {
      listing: { brand, title },
      price,
      ideaId,
    },
  } = s
  try {
    localStorage.setItem(
      shopIndex,
      JSON.stringify(
        [
          { id, title, brand, price, ideaId, created },
          ...savedShops().filter((item) => item.id !== id),
        ].slice(0, 60),
      ),
    )
  } catch {
    /* The private URL still works. */
  }
}
export function shopProduct(p: PilotPlan) {
  return {
    sku: p.listing.sku,
    title: p.listing.title,
    description: [p.listing.description, p.listing.includes].join(' '),
    price: p.price,
  }
}
export type Selection = { offer: Vendor; inputs: Inputs; quoted?: boolean }
export function enterStore(ideaId: string, selection?: Selection, project = false, variant?: string | null) {
  if (marketEntry(ideaId)) {
    const price = selection?.inputs.price
    window.location.assign(
      merchantPath(ideaId) + (price && Number.isFinite(price) ? '&price=' + price.toFixed(2) : ''),
    )
    return true
  }
  const params = new URLSearchParams({ pilot: ideaId, step: 'tienda' })
  if (variant) params.set('creative', variant)
  if (selection) {
    try {
      const key = crypto.randomUUID()
      sessionStorage.setItem('onda:selection:' + key, JSON.stringify(selection))
      params.set('pick', key)
    } catch {
      return false
    }
  }
  if (project) params.set('project', '1')
  window.location.assign('/?' + params)
  return true
}
export function fromSelection(params: URLSearchParams): Selection | undefined {
  const key = params.get('pick')
  try {
    return key
      ? (JSON.parse(sessionStorage.getItem('onda:selection:' + key) ?? 'null') ?? undefined)
      : undefined
  } catch {
    return
  }
}
export function fromProject(id: string): Project | undefined {
  try {
    return JSON.parse(localStorage.getItem('onda-usa:projects') ?? '[]').find(
      (p: Project) => p.key === 'us-' + id,
    )
  } catch {
    return
  }
}
type Creative = Pick<PilotPlan, 'channel' | 'hook' | 'creators' | 'fee' | 'listing'>
export function makePlan(
  o: Opportunity,
  a: Inputs,
  creative: Creative,
  option: { vendor?: Vendor; quoted?: boolean; project?: Project; sample?: boolean } = {},
): PilotPlan {
  const p = option.project
  const v = option.vendor
  const r = v && estimate(v, a)
  const goods = o.kind === 'Producto'
  const base = { ...creative, ideaId: o.id, price: a.price, cac: a.cac }
  if (p) {
    const m = preview(p, creative.creators * creative.fee).model
    const units = goods ? m.lot || 1 : m.capacity || a.sales
    return {
      ...base,
      vendor: p.comparison?.vendor ?? 'Costos del proyecto',
      source: 'project',
      cac: m.cac,
      units,
      stockCost: goods ? m.cost : 0,
      variable: cents((goods ? 0 : m.cost) + m.shipping + m.cac + m.extras),
      purchase: goods ? cents(units * m.cost) : 0,
      overhead: m.overhead,
      leadDays: m.leadDays || 14,
      minLot: goods ? units : 0,
      costNote:
        'Simulación con costos unitarios del proyecto y presupuesto del brief. No afecta el inventario real.',
    }
  }
  if (r && v) {
    const packages = Math.max(v.minimum ?? 1, v.tiers[0]?.from ?? 1)
    return {
      ...base,
      vendor: v.vendor,
      source: option.sample ? 'estimate' : option.quoted ? 'quote' : 'catalog',
      units: r.capacity ?? a.sales,
      purchase: r.purchase,
      stockCost: Math.round(r.stockCost * 1e6) / 1e6,
      variable: r.variable,
      overhead: a.overhead,
      leadDays: v.stage === 'delivery' && v.daysMax != null ? v.daysMax : 14,
      minLot: goods ? Math.max(1, Math.ceil((packages * v.pack) / v.perSale)) : 0,
      costNote: option.sample
        ? 'Negociación simulada. Se usan los importes del ejemplo.'
        : option.quoted
          ? 'Condiciones revisadas de la oferta seleccionada.'
          : 'Catálogo público con supuestos para importes sin confirmar. Revisá el flete, las tarifas y el plazo.',
    }
  }
  const cost = cents(o.price * 0.32)
  return {
    ...base,
    vendor: 'Pendiente de cotizar',
    source: 'estimate',
    units: a.sales,
    purchase: goods ? cents(cost * a.sales) : 0,
    stockCost: goods ? cost : 0,
    variable: cents((goods ? 0 : a.extra) + a.shipping + a.cac + a.processing),
    overhead: a.overhead,
    leadDays: 14,
    minLot: goods ? 1 : 0,
    costNote:
      'Escenario ilustrativo sin tarifa pública. Para productos se supone un costo del 32 % del precio original.',
  }
}
export function outcome(plan: PilotPlan, sold: number) {
  const { units, price, purchase, stockCost, variable, overhead, creators, fee } = plan
  const fixed = cents(overhead + creators * fee)
  const gross = cents(price * sold)
  const cash = cents(gross - fixed - purchase - variable * sold)
  const remaining = units - sold
  const inventory = cents(remaining * stockCost)
  const profit = cents(cash + inventory)
  const unit = cents(price - stockCost - variable)
  const payback =
    price > variable
      ? Math.ceil(Math.round((purchase + fixed) * 100) / Math.round((price - variable) * 100))
      : null
  return {
    fixed,
    gross,
    cash,
    remaining,
    inventory,
    profit,
    unit,
    payback: payback !== null && payback <= units ? payback : null,
    margin: gross ? (100 * profit) / gross : null,
  }
}
export function totals(shop: PilotShop) {
  const sold = shop.orders.reduce((sum, o) => sum + o.qty, 0)
  return { sold, ...outcome(shop.plan, sold) }
}
// Explicit demand scenario only. No test order is included twice or promoted to a real sale.
export function runway(s: PilotShop, perDay: number) {
  if (s.plan.minLot === 0) return { target: 0, days: null, order: 0 }
  const { remaining } = totals(s)
  const target = perDay * (s.plan.leadDays + 3)
  const need = target > 0 && remaining <= target
  return {
    target,
    days: perDay > 0 ? Math.floor(remaining / perDay) : null,
    order: need ? Math.max(s.plan.minLot, target + 7 * perDay - remaining) : 0,
  }
}
export async function loadShop(path: string, data?: unknown): Promise<PilotShop> {
  const response = await api(
    '/api/pilots' + path,
    data
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-onda-store': '1' },
          body: JSON.stringify(data),
        }
      : { cache: 'no-store' },
  )
  const result = await response.json()
  if (!response.ok) throw Error(result.error ?? 'No se pudo consultar la tienda local.')
  return result
}
