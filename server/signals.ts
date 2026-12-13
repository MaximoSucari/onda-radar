import { XMLParser } from 'fast-xml-parser'

type Item = { title: string; url: string; date?: string; tags?: string[] }
type Feed = {
  name: string
  state: 'ok' | 'error' | 'unconfigured'
  url: string
  items: Item[]
}

const regions = [
  ['AR-C', 'CABA'],
  ['US-FL', 'Florida'],
  ['BR-RJ', 'Río de Janeiro (estado)'],
] as const

async function read(name: string, url: string, load: () => Promise<Item[]>): Promise<Feed> {
  try {
    const items = await load()
    return { name, url, state: 'ok', items }
  } catch {
    return { name, url, state: 'error', items: [] }
  }
}

async function get(url: string, headers: Record<string, string> = {}) {
  const response = await fetch(url, {
    method: 'GET',
    redirect: 'error',
    headers,
    signal: AbortSignal.timeout(6000),
  })
  if (!response.ok) throw new Error('La fuente no está disponible.')
  return response
}

function google(geo: string, region: string): Promise<Feed> {
  return read(`Google Trends · ${region}`, `https://trends.google.com/trending?geo=${geo}`, async () => {
    const response = await get(`https://trends.google.com/trending/rss?geo=${geo}`)
    const parser = new XMLParser({
      parseTagValue: false,
      isArray: (tag) => tag === 'item',
    })
    const channel = parser.parse(await response.text(), true)?.rss?.channel
    if (!channel || typeof channel !== 'object') throw new Error('RSS inválido.')
    const rows: { title?: string; pubDate?: string }[] = channel.item ?? []
    return rows.map((row) => {
      const title = row.title?.trim()
      if (!title) throw new Error('Falta el término de búsqueda.')
      // The RSS item link goes back to the entire feed. Link to the specific query instead.
      const query = new URLSearchParams({ geo, q: title, date: 'now 7-d' })
      const url = `https://trends.google.com/trends/explore?${query}`
      const timestamp = Date.parse(row.pubDate ?? '')
      return Number.isFinite(timestamp)
        ? { title, url, date: new Date(timestamp).toISOString() }
        : { title, url }
    })
  })
}

async function mercadoLibre(): Promise<Feed> {
  const name = 'Mercado Libre · Trajes de baño (AR)'
  const url = 'https://developers.mercadolibre.com.ar/es_ar/metricas/tendencias'
  const token = process.env.MELI_ACCESS_TOKEN?.trim()
  if (!token) return { name, url, state: 'unconfigured', items: [] }
  return read(name, url, async () => {
    const response = await get('https://api.mercadolibre.com/trends/MLA/MLA430281', {
      Authorization: `Bearer ${token}`,
    })
    const rows: unknown = await response.json()
    if (!Array.isArray(rows)) throw new Error('Respuesta inválida.')
    return rows.map((row) => {
      const title = row.keyword?.trim()
      const link = new URL(row.url)
      if (!title || link.protocol !== 'https:' || !/(^|\.)mercadolibre\.com\.ar$/.test(link.hostname)) {
        throw new Error('Tendencia inválida.')
      }
      return { title, url: link.href }
    })
  })
}

export async function signals(): Promise<{ feeds: Feed[] }> {
  const feeds = await Promise.all([...regions.map(([geo, name]) => google(geo, name)), mercadoLibre()])
  return { feeds }
}

const publications = [
  ['ELLE Brasil', 'https://elle.com.br/feed'],
  ['CLAUDIA', 'https://claudia.abril.com.br/moda/feed/'],
  ['TN Estilo', 'https://tn.com.ar/arc/outboundfeeds/rss/category/estilo/?outputType=xml'],
] as const

function plainText(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

type Article = { title?: string; link?: string; pubDate?: string; category?: string[] }

function articles(xml: string, origin: string): Item[] {
  const parser = new XMLParser({
    parseTagValue: false,
    htmlEntities: true,
    isArray: (tag) => tag === 'item' || tag === 'category',
  })
  const channel = parser.parse(xml, true)?.rss?.channel
  if (!channel || typeof channel !== 'object') throw new Error('RSS inválido.')
  const rows: Article[] = channel.item ?? []
  const items: Item[] = []
  for (const row of rows) {
    const title = plainText(row.title)
    const timestamp = Date.parse(row.pubDate ?? '')
    const link = typeof row.link === 'string' ? URL.parse(row.link) : null
    if (!title || !Number.isFinite(timestamp)) continue
    if (link?.protocol !== 'https:' || link.origin !== origin || link.username || link.password) continue
    const tags = [...new Set((row.category ?? []).map(plainText).filter(Boolean))].slice(0, 15)
    const item: Item = { title, url: link.href, date: new Date(timestamp).toISOString() }
    if (tags.length) item.tags = tags
    items.push(item)
  }
  if (rows.length && !items.length) throw new Error('El medio no devolvió artículos válidos.')
  return items
}

export async function editorial(): Promise<{ feeds: Feed[] }> {
  const feeds = await Promise.all(
    publications.map(([name, url]) =>
      read(name, url, async () => {
        const response = await get(url)
        return articles(await response.text(), new URL(url).origin)
      }),
    ),
  )
  return { feeds }
}
