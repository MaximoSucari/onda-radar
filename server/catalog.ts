import { ideas, praga, proverbio, type Price } from '../src/catalog.ts'

type Prices = Record<string, Price>
type Variant = {
  product_id?: number
  name?: string
  price: unknown
  availability_status?: { region: string; status: string }[]
}

function amount(raw: unknown) {
  if (typeof raw === 'string' && /^\d+(?:\.\d+)?$/.test(raw)) raw = Number(raw)
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : undefined
}

async function load(url: string) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(7000) })
  if (!response.ok) throw new Error('Catálogo no disponible.')
  return response
}

async function printful(id: string): Promise<Prices> {
  const response = await load('https://api.printful.com/products/' + id)
  const { result } = (await response.json()) as {
    result: { product: { id: number; currency: string }; variants: Variant[] }
  }
  if (
    result.product.currency !== 'USD' ||
    String(result.product.id) !== id ||
    !Array.isArray(result.variants)
  )
    return {}
  const options = result.variants
    .flatMap((variant) => {
      if (variant?.product_id != null && String(variant.product_id) !== id) return []
      const us = variant?.availability_status?.find((entry) => entry.region === 'US')
      const price = amount(variant?.price)
      if (!us?.status || price === undefined) return []
      return [{ price, name: variant.name, available: us.status === 'in_stock' }]
    })
    .sort((a, b) => a.price - b.price)
  const available = options.filter((v) => v.available)
  // If every US variant is unavailable, keep only the explicitly marked reference price.
  const range = available.length ? available : options
  if (!range.length) return {}
  return {
    [id]: {
      value: range[0].price,
      max: range[range.length - 1].price,
      variant: range[0].name,
      count: available.length,
      available: available.length > 0,
      when: new Date().toISOString(),
    },
  }
}

async function wholesale(url: string): Promise<Prices> {
  const html = await (await load(url)).text()
  const when = new Date().toISOString()
  const entries: Prices = {}
  const products = new Map(ideas.flatMap(({ ar }) => (ar.key ? [[ar.url, ar.key] as const] : [])))
  const scripts = /<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi
  for (const [, json] of html.matchAll(scripts)) {
    try {
      const product = JSON.parse(json)
      const offer = product?.offers
      if (product?.['@type'] !== 'Product' || offer?.priceCurrency !== 'ARS' || typeof offer.url !== 'string')
        continue
      const link = new URL(offer.url, url)
      if (link.origin !== new URL(url).origin) continue
      const key = products.get(link.origin + link.pathname.replace(/\/?$/, '/'))
      const value = amount(offer.price)
      const status = /^https?:\/\/schema\.org\/(InStock|OutOfStock|SoldOut|Discontinued)$/.exec(
        offer.availability,
      )
      if (key && value !== undefined && status)
        entries[key] = { value, available: status[1] === 'InStock', when }
    } catch {
      // An unrelated or malformed JSON-LD block shouldn't hide the next product.
    }
  }
  return entries
}

export async function prices(): Promise<Prices> {
  const ids = new Set(ideas.flatMap(({ us }) => (us.key && /^\d+$/.test(us.key) ? [us.key] : [])))
  const sources = [...Array.from(ids, printful), wholesale(praga), wholesale(proverbio)]
  const results = await Promise.all(sources.map((source) => source.catch(() => ({}))))
  return Object.assign({}, ...results)
}
