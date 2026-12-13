import { topCases, type MarketCase } from './arbitrage.ts'
import feed from '../data/markets.json' with { type: 'json' }
import type { Opportunity } from './research.ts'
export type Entry = MarketCase & {
  id: string
  slug: string
  market: string
  title: string
  en: string
  copy: string
  sourcing: string
}
export const collected = feed.checkedAt
export const rateUrl = feed.rateUrl
export const rateDate = feed.rates[0].date
export const catalog = feed.cases as Entry[]
export const priceOrigin = (item: MarketCase) =>
  item.currency + ' ' + item.amount.toLocaleString('es-AR', { useGrouping: 'always' })
export function referencePrice(item: MarketCase) {
  const rate = feed.rates.find((r) => r.base === 'USD' && r.quote === item.currency)?.rate
  if (!rate || !Number.isFinite(rate) || rate <= 0) throw Error('Falta la referencia de moneda')
  return Math.round((item.amount / rate) * 100) / 100
}
export type CheckIndex = Record<string, { status: 'ok' | 'unavailable' | 'changed'; checkedAt: string }>
export function ranked(asOf: string, checks: CheckIndex = {}) {
  return topCases(
    catalog.filter((c) => checks[c.url]?.status !== 'changed'),
    asOf,
  ) as Entry[]
}
export function toIdea(c: Entry): Opportunity {
  return {
    id: c.id,
    title: c.title,
    sector: c.market,
    kind: 'Producto',
    customer: 'Clientes de ' + c.destination,
    problem: c.problem,
    offer: c.transfer,
    rationale: c.product + ' · ' + c.business,
    price: referencePrice(c),
    pricing: 'Equivalente del precio de origen. Falta validar el precio local.',
    pilot: c.transfer,
    risk: c.risk,
    en: c.en,
    hook: c.copy,
    sourcing: c.sourcing,
    evidence: [
      {
        id: c.id,
        channel: 'Web',
        source: new URL(c.url).hostname.replace('www.', ''),
        sector: c.market,
        title: c.quote,
        date: c.date,
        url: c.url,
      },
    ],
  }
}
export const marketEntry = (id: string) => catalog.find((c) => c.id === id)
export const merchantPath = (id: string) => '/?sell=' + encodeURIComponent(id)

export function photoFiles(item: Pick<Entry, 'slug'>) {
  return item.slug === 'fan-bag' ? ['fan-bag.webp', 'fan-bag-detail.webp'] : [item.slug + '.webp']
}
