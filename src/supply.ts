import { preview, editAssumptions } from './assumptions.ts'
import { prepareBusiness, type Project } from './engine.ts'
import type { Opportunity } from './research.ts'

export type Vendor = {
  vendor: string
  item: string
  url: string
  us: string
  basis: 'component' | 'finished' | 'monthly' | 'once'
  pod?: boolean
  pack: number
  perSale: number
  minimum: number | null
  minimumUsd?: number
  tiers: { from: number; price: number }[]
  setup: number | null
  freight: number | null
  lead: string
  stage: 'production' | 'dispatch' | 'delivery' | 'access' | 'unknown'
  daysMin: number | null
  daysMax: number | null
  note: string
  sources: string[]
  checked: string
}
export type SupplierLink = {
  status: 'ok' | 'gone' | 'blocked' | 'unknown'
  checkedAt: string
  code?: number
  reason?: string
}
export type SupplyState = {
  links?: Record<string, SupplierLink>
  offers: Vendor[]
  running: boolean
  domains?: string[]
  updated?: number
  error?: string
}
export function supplierStatus(check?: SupplierLink) {
  switch (check?.status) {
    case 'ok':
      return 'Enlace accesible'
    case 'blocked':
      return 'Acceso restringido'
    case 'gone':
      return 'Ficha retirada'
    default:
      return 'Enlace sin confirmar'
  }
}
export function availableOffers(offers: Vendor[], links: SupplyState['links']) {
  if (!links) return offers
  const available = (url: string) => links[url]?.status !== 'gone'
  return offers
    .filter((v) => available(v.url))
    .map((v) => (v.sources.every(available) ? v : { ...v, sources: v.sources.filter(available) }))
}
const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
export function assumptions(o: Opportunity, production: number) {
  const m = preview(prepareBusiness(o), production).model
  const goods = o.kind === 'Producto'
  return {
    sales: goods ? (o.id === '72a10eb16346' ? 25 : 100) : o.kind === 'Servicio' ? 10 : 25,
    price: m.price,
    extra: goods ? 3 : m.cost,
    freight: goods ? 25 : 0,
    setup: goods ? 25 : 0,
    shipping: m.shipping,
    processing: m.extras,
    cac: m.cac,
    production: m.fixed,
    overhead: m.overhead,
  }
}
export type Inputs = ReturnType<typeof assumptions>
export type Key = keyof Inputs
export function estimate(v: Vendor, a: Inputs) {
  const goods = v.basis === 'component' || v.basis === 'finished'
  if (
    !v.tiers.length ||
    !Number.isSafeInteger(a.sales) ||
    a.sales < 1 ||
    a.price <= 0 ||
    Object.values(a).some((n) => !Number.isFinite(n) || n < 0)
  )
    return null
  // The first priced quantity can exceed the explicit MOQ. Don't assume a smaller order costs the same.
  const needed = goods ? Math.ceil((a.sales * v.perSale) / v.pack) : 1
  const floor = Math.max(needed, v.minimum ?? 1, v.tiers[0].from)
  // A dollar minimum applies to goods, before freight and setup. Check that the
  // order still belongs to the price tier after increasing the package count.
  let packages = 0,
    rate = 0
  for (const [i, t] of v.tiers.entries()) {
    const amount = v.minimumUsd ?? 0
    if (amount > 0 && t.price === 0) continue
    const qty = Math.max(floor, t.from, amount > 0 ? Math.ceil(amount / t.price) : 0)
    if (qty >= (v.tiers[i + 1]?.from ?? Infinity)) continue
    if (!packages || qty * t.price < packages * rate) {
      packages = qty
      rate = t.price
    }
  }
  if (!Number.isSafeInteger(packages) || packages < 1) return null
  const quantity = packages * v.pack
  const capacity = goods ? Math.floor(quantity / v.perSale) : null
  const subtotal = round(packages * rate)
  const freight = v.freight ?? a.freight
  const setup = v.setup ?? a.setup
  const purchase = round(subtotal + freight + setup)
  // Only the pieces used are expensed. Setup is charged entirely to this pilot.
  const inventory = goods ? round(((subtotal + freight) * (quantity - a.sales * v.perSale)) / quantity) : 0
  const stockCost = goods ? ((subtotal + freight) * v.perSale) / quantity : 0
  const extra = v.basis === 'finished' ? 0 : a.extra
  const variable = round(extra + a.shipping + a.processing + a.cac)
  const fixed = round(a.production + a.overhead + setup + (goods ? 0 : subtotal + freight))
  const revenue = round(a.price * a.sales)
  const outlay = round(purchase + a.production + a.overhead + variable * a.sales)
  const cash = round(revenue - outlay)
  const profit = round(cash + inventory)
  const margin = (profit / revenue) * 100
  const perSale = round(a.price - variable - stockCost)
  const remaining = round(a.price - variable)
  const recover =
    remaining > 0
      ? Math.ceil(Math.round((purchase + a.production + a.overhead) * 100) / Math.round(remaining * 100))
      : null
  const breakeven = recover !== null && (capacity === null || recover <= capacity) ? recover : null
  return {
    goods,
    packages,
    quantity,
    capacity,
    rate,
    subtotal,
    freight,
    setup,
    purchase,
    inventory,
    stockCost,
    extra,
    variable,
    fixed,
    revenue,
    outlay,
    cash,
    profit,
    margin,
    perSale,
    breakeven,
  }
}
export type Estimate = NonNullable<ReturnType<typeof estimate>>
export function compare(offers: Vendor[], a: Inputs, links?: SupplyState['links']) {
  const accessible = (v: Vendor) => Number(links?.[v.url]?.status === 'ok')
  return availableOffers(offers, links)
    .map((v) => ({ v, result: estimate(v, a) }))
    .sort(
      (x, y) =>
        Number(!!y.result) - Number(!!x.result) ||
        accessible(y.v) - accessible(x.v) ||
        (x.result && y.result ? y.result.cash - x.result.cash || y.result.profit - x.result.profit : 0),
    )
}
export function adopt(o: Opportunity, v: Vendor, a: Inputs, project?: Project): Project {
  const p = project ?? prepareBusiness(o)
  const r = estimate(v, a)
  if (!r || p.model.validated || p.idea.id !== o.id) return p
  const model = editAssumptions(p.model, 'Base', {
    cost: round(r.stockCost + r.extra),
    price: a.price,
    cac: a.cac,
    shipping: a.shipping,
    extras: a.processing,
    fixed: a.production,
    overhead: round(r.fixed - a.production),
    ...(r.capacity !== null ? { lot: r.capacity } : {}),
    validated: false,
  })
  return {
    ...p,
    model,
    comparison: { input: { ...a }, url: v.url, vendor: v.vendor },
    supply: {
      ...p.supply,
      name: v.vendor,
      url: v.url,
      match: 'quote',
      note: `${v.item}. ${v.lead} ${v.note} Estimación del primer mes con ${a.sales} ventas. Verificá los importes antes de comprar.`,
    },
  }
}
