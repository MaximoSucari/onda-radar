import { isIP } from 'node:net'

export type Listing = { title: string; url: string; seller: string; price: number | null; delivery?: string }

const endpoint = 'https://catalog.shopify.com/api/ucp/mcp'
// Shopify's public demo capability profile for anonymous Catalog calls.
const profile = 'https://shopify.dev/ucp/agent-profiles/examples/2026-08-25/valid-with-capabilities.json'
const limit = 4
const destination = { country: 'US', region: 'FL', postal_code: '33101' }
const dates = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'America/New_York',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

function deliveryWindow(methods: unknown) {
  if (!Array.isArray(methods)) return
  for (const method of methods) {
    if (
      method?.type !== 'shipping' ||
      method.availability?.available === false ||
      !Array.isArray(method.options)
    )
      continue
    for (const option of method.options) {
      const start = option?.earliest_fulfillment_time
      const end = option?.latest_fulfillment_time
      if (typeof start !== 'string' || typeof end !== 'string') continue
      const min = Date.parse(start)
      const max = Date.parse(end)
      if (min <= max && max >= Date.now()) return dates.formatRange(min, max)
    }
  }
}

function listingUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value) || /[\s\\<>]/.test(value)) return false
  try {
    const { hostname, port, username, password, pathname } = new URL(value)
    return (
      !port &&
      !username &&
      !password &&
      !isIP(hostname) &&
      /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(hostname) &&
      !/\.(local|localhost|internal|invalid|example|test|home|arpa|onion)$/.test(hostname) &&
      !/^\/(cart|buy|checkouts?)(\/|$)/i.test(pathname)
    )
  } catch {
    return false
  }
}

function label(value: unknown) {
  return typeof value === 'string' && !/[<>]/.test(value) ? value.trim() : ''
}

// A shopper-initiated lookup only. Never persist the results or alter merchant attribution.
export async function searchShop(query: string): Promise<Listing[]> {
  const term = query.trim()
  if (!term || term.length > 500) throw new Error('Búsqueda de productos inválida')
  const response = await fetch(endpoint, {
    method: 'POST',
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'search_catalog',
        arguments: {
          meta: { 'ucp-agent': { profile } },
          catalog: {
            query: term,
            context: { address_country: 'US', currency: 'USD' },
            filters: { available: true, ships_to: destination, ships_from: [{ country: 'US' }] },
            view: 'compact',
            pagination: { limit },
          },
        },
      },
    }),
  })
  if (!response.ok) throw new Error('Shopify Catalog HTTP ' + response.status)
  const payload = await response.json()
  const content = payload?.result?.structuredContent
  if (
    payload?.error ||
    payload?.result?.isError ||
    !Array.isArray(content?.products) ||
    (Array.isArray(content.messages) &&
      content.messages.some((m: { severity?: string }) => m?.severity === 'error'))
  ) {
    throw new Error('Shopify Catalog no devolvió un catálogo válido')
  }
  const listings: Listing[] = []
  for (const product of content.products) {
    if (!Array.isArray(product?.variants)) continue
    for (const variant of product.variants) {
      if (!variant || variant.availability?.available === false) continue
      const seller = label(variant.seller?.name)
      const title = label(product.title) || label(variant.title)
      const url = variant.url
      if (!seller || !title || !listingUrl(url) || listings.some((item) => item.url === url)) continue
      const amount = variant.price?.amount
      const price =
        variant.price?.currency === 'USD' && Number.isSafeInteger(amount) && amount >= 0 ? amount / 100 : null
      const delivery = deliveryWindow(variant.fulfillment?.methods)
      listings.push({ title, seller, url, price, ...(delivery ? { delivery } : {}) })
      break
    }
    if (listings.length === limit) break
  }
  return listings
}
