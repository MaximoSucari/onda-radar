import { cents, outcome, type PilotOrder, type PilotPlan } from './commerce.ts'

// All scenarios are assumptions for one pilot. No input comes from creator or ad analytics.
export const adBudgets = { ugc: 0, test: 180, scale: 360 }
export type DemandScenario = keyof typeof adBudgets
export type DemandMedium = 'ugc' | 'paid_social'
export const sensitivities = {
  low: { organicCtr: 1, paidCtr: 1.5, conversion: 2 },
  base: { organicCtr: 2, paidCtr: 2.5, conversion: 4 },
  high: { organicCtr: 3, paidCtr: 4, conversion: 6 },
}
export type Sensitivity = keyof typeof sensitivities
export const organicImpressionsPerVideo = 5000
export const costPerThousand = 6

export function projectDemand(plan: PilotPlan, sensitivity: Sensitivity = 'base') {
  const scenario = plan.creators ? (plan.demand ?? 'test') : 'ugc'
  const production = cents(plan.creators * plan.fee)
  const spend = adBudgets[scenario]
  const { organicCtr, paidCtr, conversion } = sensitivities[sensitivity]
  const organicImpressions = plan.creators * organicImpressionsPerVideo
  const paidImpressions = Math.round((spend * 1000) / costPerThousand)
  const organicClicks = Math.round((organicImpressions * organicCtr) / 100)
  const paidClicks = Math.round((paidImpressions * paidCtr) / 100)
  const organicDemand = Math.round((organicClicks * conversion) / 100)
  const paidDemand = Math.round((paidClicks * conversion) / 100)
  // Organic traffic tests the clips first. Only the remaining inventory can be sold via ads.
  const organicOrders = Math.min(organicDemand, plan.units)
  const paidOrders = Math.min(paidDemand, plan.units - organicOrders)
  const orders = organicOrders + paidOrders
  const gross = cents(orders * plan.price)
  const paidRevenue = cents(paidOrders * plan.price)
  const totalSpend = cents(production + spend)
  // outcome already includes production and a per-unit acquisition allowance. Replace the
  // allowance with this budget once. Old pilots lacking the allowance cannot show a profit.
  const cac = plan.cac
  const profit =
    cac !== undefined && cac >= 0 && cac <= plan.variable
      ? cents(outcome(plan, orders).profit + cac * orders - spend)
      : null
  return {
    scenario,
    production,
    spend,
    totalSpend,
    organicImpressions,
    paidImpressions,
    organicClicks,
    paidClicks,
    clicks: organicClicks + paidClicks,
    organicOrders,
    paidOrders,
    orders,
    unmet: organicDemand + paidDemand - orders,
    gross,
    paidRevenue,
    profit,
    cpc: paidClicks ? cents(spend / paidClicks) : null,
    blendedCac: orders ? cents(totalSpend / orders) : null,
    roas: spend ? cents(paidRevenue / spend) : null,
  }
}

export const mediaLabels = {
  ugc: 'UGC orgánico',
  paid_social: 'Ads',
  direct: 'Directo',
  unknown: 'Sin medio',
}
type Source = keyof typeof mediaLabels
function source(order: PilotOrder): Source {
  if (order.channel === 'direct') return 'direct'
  return order.medium === 'ugc' || order.medium === 'paid_social' ? order.medium : 'unknown'
}
export const mediumLabel = (order: PilotOrder) => mediaLabels[source(order)]

export function orderAttribution(orders: PilotOrder[]) {
  const totals: Record<Source, { count: number; revenue: number }> = {
    ugc: { count: 0, revenue: 0 },
    paid_social: { count: 0, revenue: 0 },
    direct: { count: 0, revenue: 0 },
    unknown: { count: 0, revenue: 0 },
  }
  for (const order of orders) {
    const item = totals[source(order)]
    item.count++
    item.revenue = cents(item.revenue + order.total)
  }
  return totals
}
