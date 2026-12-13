type Snapshot = { configured: boolean; found: boolean; stock?: number; unitsByWeek?: number[] }
type Variant = { sku: string | null; inventoryQuantity: number | null; inventoryItem: { tracked: boolean } }
type Page<T> = { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor?: string | null } }
type Order = {
  createdAt: string
  cancelledAt: string | null
  test: boolean
  displayFinancialStatus: string | null
  lineItems: Page<{ sku: string | null; currentQuantity: number }>
}

const variantsQuery = `query FindSku($filter: String!) {
  shop { ianaTimezone }
  productVariants(first: 50, query: $filter) {
    nodes { sku inventoryQuantity inventoryItem { tracked } }
    pageInfo { hasNextPage }
  }
}`

const ordersQuery = `query Sales($filter: String!, $after: String) {
  orders(first: 25, query: $filter, after: $after, sortKey: CREATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes {
      createdAt cancelledAt test displayFinancialStatus
      lineItems(first: 20) {
        pageInfo { hasNextPage }
        nodes { sku currentQuantity }
      }
    }
  }
}`

const dayMs = 86_400_000

// Use calendar days in the store's time zone, including across DST changes.
function localDay(timeZone: string) {
  const format = new Intl.DateTimeFormat('en-US', { timeZone })
  return (date: Date) => {
    const [month, day, year] = format.format(date).split('/').map(Number)
    return Date.UTC(year!, month! - 1, day!) / dayMs
  }
}

export async function shopify(sku: string): Promise<Snapshot> {
  const store = process.env.SHOPIFY_STORE?.trim().toLowerCase()
  const token = process.env.SHOPIFY_ADMIN_TOKEN?.trim()
  if (!store || !token) return { configured: false, found: false }
  const name = store.replace(/\.myshopify\.com$/, '')
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(name)) {
    throw new Error('SHOPIFY_STORE debe ser el nombre de la tienda o su dominio myshopify.com.')
  }
  sku = sku.trim()
  if (!sku || sku.length > 255 || /[\x00-\x1f*]/.test(sku)) throw new Error('SKU no válido.')
  const bySku = `sku:"${sku.replace(/[\\":()]/g, '\\$&')}"`
  const signal = AbortSignal.timeout(10_000)
  const headers = { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token }

  async function read<T>(query: string, variables: Record<string, string | null>): Promise<T> {
    const response = await fetch(`https://${name}.myshopify.com/admin/api/2026-10/graphql.json`, {
      method: 'POST',
      redirect: 'error',
      signal,
      headers,
      body: JSON.stringify({ query, variables }),
    }).catch(() => {
      throw new Error('No se pudo conectar con Shopify.')
    })
    if (!response.ok) throw new Error(`Shopify respondió con HTTP ${response.status}.`)
    const result = (await response.json().catch(() => null)) as { data?: T; errors?: unknown[] } | null
    if (!result?.data || result.errors?.length) throw new Error('Shopify no pudo completar la consulta.')
    return result.data
  }

  const { shop, productVariants } = await read<{
    shop: { ianaTimezone: string }
    productVariants: Page<Variant>
  }>(variantsQuery, { filter: bySku })
  const matches = productVariants.nodes.filter((v) => v.sku === sku)
  if (matches.length > 1 || productVariants.pageInfo.hasNextPage) {
    throw new Error('No se pudo identificar una única variante para ese SKU.')
  }
  const variant = matches[0]
  if (!variant) return { configured: true, found: false }
  const result: Snapshot = { configured: true, found: true }
  if (
    variant.inventoryItem.tracked &&
    variant.inventoryQuantity !== null &&
    Number.isInteger(variant.inventoryQuantity)
  ) {
    result.stock = variant.inventoryQuantity
  }

  // Orders require a separate scope. Never turn missing or partial history into zero sales.
  try {
    const dayOf = localDay(shop.ianaTimezone)
    const today = dayOf(new Date())
    const first = today - 28
    const iso = (day: number) => new Date(day * dayMs).toISOString()
    // Pad UTC bounds, then assign line items to the exact local day below.
    const filter = `${bySku} created_at:>='${iso(first - 1)}' created_at:<'${iso(today + 1)}'`
    const units = [0, 0, 0, 0]
    let after: string | null = null
    for (let page = 0; page < 10; page++) {
      const { orders }: { orders: Page<Order> } = await read(ordersQuery, { filter, after })
      for (const order of orders.nodes) {
        if (
          order.test ||
          order.cancelledAt ||
          !['PAID', 'PARTIALLY_REFUNDED'].includes(order.displayFinancialStatus ?? '')
        )
          continue
        const week = Math.floor((dayOf(new Date(order.createdAt)) - first) / 7)
        if (week < 0 || week >= 4) continue
        if (order.lineItems.pageInfo.hasNextPage !== false) return result
        for (const item of order.lineItems.nodes) {
          if (item.sku !== sku) continue
          if (!Number.isInteger(item.currentQuantity) || item.currentQuantity < 0) return result
          units[week] = units[week]! + item.currentQuantity
        }
      }
      if (orders.pageInfo.hasNextPage === false) return { ...result, unitsByWeek: units }
      if (!orders.pageInfo.endCursor) return result
      after = orders.pageInfo.endCursor
    }
  } catch {
    // Product and inventory access can still be useful without read_orders.
  }
  return result
}
