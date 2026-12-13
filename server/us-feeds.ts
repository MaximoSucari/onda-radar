import { XMLParser } from 'fast-xml-parser'

type Item = { title: string; url: string; date: string; description?: string }
type Feed = { name: string; sector: string; url: string; state: 'ok' | 'error'; items: Item[] }
type Entry = {
  title?: unknown
  link?: Array<string | { '@_rel'?: string; '@_href'?: string; '#text'?: string }>
  pubDate?: string
  published?: string
  updated?: string
  description?: unknown
  summary?: unknown
}

// US publications, not a guarantee that every story is about the domestic market.
const sources = [
  ['Whole Dog Journal', 'Mascotas', 'https://www.whole-dog-journal.com/feed/'],
  ['Apartment Therapy', 'Hogar', 'https://www.apartmenttherapy.com/main.rss'],
  ['Motherly', 'Crianza', 'https://mother.ly/feed/'],
  ['The Kitchn', 'Cocina', 'https://www.thekitchn.com/main.rss'],
  ['Condé Nast Traveler', 'Viajes', 'https://www.cntraveler.com/feed/rss'],
  ['Runner’s World', 'Deportes', 'https://www.runnersworld.com/rss/all.xml'],
  ['WIRED Gear', 'Tecnología', 'https://www.wired.com/feed/category/gear/latest/rss'],
  ['Small Business Trends', 'Pequeños negocios', 'https://smallbiztrends.com/feed/'],
  ['Garden Betty', 'Jardinería', 'https://gardenbetty.com/feed/'],
  ['Bicycling', 'Movilidad', 'https://www.bicycling.com/rss/all.xml'],
  ['Make:', 'Hobbies', 'https://makezine.com/feed/'],
  ['Allure', 'Belleza', 'https://www.allure.com/feed/rss'],
  ['Practical Ecommerce', 'Comercio electrónico', 'https://www.practicalecommerce.com/feed'],
  ['Family Handyman', 'Bricolaje', 'https://www.familyhandyman.com/feed/'],
  ['Eater', 'Cocina', 'https://www.eater.com/rss/index.xml'],
  ['The Verge', 'Tecnología', 'https://www.theverge.com/rss/index.xml'],
  ['Petfood Industry', 'Mascotas', 'https://www.petfoodindustry.com/rss'],
  ['Retail Dive', 'Pequeños negocios', 'https://www.retaildive.com/feeds/news/'],
  ['Bon Appétit', 'Cocina', 'https://www.bonappetit.com/feed/rss'],
] as const

const named: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  ndash: '–',
  mdash: '—',
  hellip: '…',
}

function plain(value: unknown) {
  if (value && typeof value === 'object' && '#text' in value) value = value['#text']
  if (typeof value !== 'string') return ''
  // HTML inside CDATA can still contain character references after XML parsing.
  return value
    .replace(/&(#\d{1,7}|#x[\da-f]{1,6}|[a-z]+);/gi, (match, entity: string) => {
      if (!entity.startsWith('#')) return Object.hasOwn(named, entity) ? named[entity] : match
      const code = /^#x/i.test(entity) ? parseInt(entity.slice(2), 16) : Number(entity.slice(1))
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    })
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.!?])/g, '$1')
    .trim()
}

function articleUrl(links: Entry['link'], origin: string) {
  for (const link of links ?? []) {
    if (typeof link !== 'string' && link['@_rel'] && link['@_rel'] !== 'alternate') continue
    const raw = typeof link === 'string' ? link : (link['@_href'] ?? link['#text'])
    const url = typeof raw === 'string' && URL.parse(raw)
    if (!url || url.protocol !== 'https:' || url.origin !== origin || url.username || url.password) continue
    url.hash = ''
    for (const key of [...url.searchParams.keys()]) if (/^utm_/i.test(key)) url.searchParams.delete(key)
    return url.href
  }
}

function articles(xml: string, origin: string): Item[] {
  if (xml.length > 2_000_000 || /<!ENTITY\b|<!DOCTYPE\b/i.test(xml)) throw new Error('XML no admitido.')
  const parser = new XMLParser({
    ignoreAttributes: false,
    parseTagValue: false,
    htmlEntities: true,
    isArray: (tag) => tag === 'item' || tag === 'entry' || tag === 'link',
  })
  const document = parser.parse(xml, true)
  const channel = document.rss?.channel ?? document.feed
  if (!channel || typeof channel !== 'object') throw new Error('Se esperaba RSS o Atom.')
  const rows: Entry[] = channel.item ?? channel.entry ?? []
  const now = Date.now()
  const cutoff = now - 45 * 86_400_000
  const unique = new Map<string, Item>()
  for (const row of rows) {
    const stamp = Date.parse(row.pubDate ?? row.published ?? row.updated ?? '')
    if (!Number.isFinite(stamp) || stamp < cutoff || stamp > now) continue
    const url = articleUrl(row.link, origin)
    const title = plain(row.title)
    if (!url || !title) continue
    const date = new Date(stamp).toISOString()
    const previous = unique.get(url)
    if (previous && previous.date >= date) continue
    const description = plain(row.description ?? row.summary)
      .replace(/^The article .*? appeared first on Garden Betty\.\s*/i, '')
      .replace(
        /\s+(?:READ MORE[.…]*|Read other Garden Betty articles .*|The post .* appeared first on .*)$/i,
        '',
      )
      .slice(0, 260)
      .trim()
    const item: Item = { title, date, url }
    if (description) item.description = description
    unique.set(url, item)
  }
  return [...unique.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12)
}

async function read([name, sector, url]: (typeof sources)[number], signal: AbortSignal): Promise<Feed> {
  try {
    const response = await fetch(url, { method: 'GET', redirect: 'error', signal })
    if (!response.ok) throw new Error('El medio no respondió correctamente.')
    const items = articles(await response.text(), new URL(url).origin)
    return { name, sector, url, state: 'ok', items }
  } catch {
    return { name, sector, url, state: 'error', items: [] }
  }
}

export async function usFeeds(): Promise<Feed[]> {
  const feeds: Feed[] = []
  const deadline = AbortSignal.timeout(8000)
  let next = 0
  async function worker() {
    while (next < sources.length) {
      const index = next++
      feeds[index] = await read(sources[index], deadline)
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  return feeds
}
