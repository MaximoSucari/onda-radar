export type MarketCase = {
  business: string
  businessUrl?: string
  product: string
  origin: string
  country: string
  currency: string
  amount: number
  buyers: number
  unit: string
  kind: 'preorder' | 'sales'
  date: string
  url: string
  quote: string
  problem: string
  transfer: string
  destination: string
  risk: string
}

const textFields = [
  'business',
  'product',
  'origin',
  'country',
  'currency',
  'unit',
  'quote',
  'problem',
  'transfer',
  'destination',
  'risk',
] as const

const fold = (text: string) =>
  text
    .normalize('NFKC')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
const key = (text: string) => fold(text).replace(/[^\p{L}\p{N}]/gu, '')

function city(value: string) {
  const name = key(value.split(/[,（(]/)[0])
  if (['ny', 'nyc', 'newyorkcity', 'nuevayork'].includes(name)) return 'newyork'
  if (['la', 'losangeles'].includes(name)) return 'losangeles'
  if (['sf', 'sanfrancisco'].includes(name)) return 'sanfrancisco'
  return name
}

function validDate(date: string) {
  if (typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date)) return false
  const value = new Date(date)
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date
}

// A public-looking citation is necessary, but only a reader or the collector can verify the live page.
function publicSource(value: string) {
  if (typeof value !== 'string' || !/^https?:\/\/[^\s\\]+$/i.test(value)) return
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return
  }
  if (url.username || url.password) return
  const host = url.hostname.replace(/\.$/, '').replace(/^www\./, '')
  if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) return
  if (
    /(?:^|\.)(?:localhost|local|internal|home|lan|invalid|test|example|example\.(?:org|com|net))$/.test(host)
  )
    return
  for (const k of [...url.searchParams.keys()]) {
    if (/^(?:utm_.*|ref|referrer|fbclid|gclid|msclkid)$/i.test(k)) url.searchParams.delete(k)
  }
  url.searchParams.sort()
  return { host, id: host + url.pathname.replace(/\/+$/, '') + url.search }
}

const crowdfunding =
  /(?:^|\.)(?:kickstarter\.com|indiegogo\.com|backerkit\.com|ulule\.com|makuake\.com|camp-fire\.jp|greenfunding\.jp|kibidango\.com|motion-gallery\.net|zeczec\.com|flyingv\.cc|wadiz\.kr|verkami\.com|goteo\.org|crowdfunder\.co\.uk|pozible\.com|wemakeit\.com)$/
const support =
  /\b(?:pre[ -]?(?:order\w*|venta\w*|compra\w*|pedido\w*)|backers?|backed|pledge\w*|patrocinador\w*|mecenas|crowdfunding|aportantes?|apoyos?|aportes?|aportaron|padrinos?|reservas?|reservaron|financiadores?)\b|支援|応援|先行販売|予約|支持|[贊赞]助|[預预][售購购]|[眾众]籌|众筹/
const buyerLabel =
  /(?:\b(?:backers?|buyers?|customers?|purchasers?|compradores|clientes|patrocinadores|mecenas|aportantes|apoyos|aportes|padrinos|financiadores)|(?:支援|応援購入|購入)者数?|(?:[贊赞]助|支持|購買|购买)人[數数]?|[購购][買买]者)\s*[:×(\-]?\s*$/
const buyerCount =
  /^\s*(?:(?:backers?|buyers?|customers?|purchasers?|people (?:bought|purchased|backed|ordered|pledged|pre[ -]?ordered)|compradores|clientes|patrocinadores|mecenas|aportantes|apoyos|aportes|padrinos|financiadores|personas (?:compraron|pagaron|aportaron|reservaron))\b|人\s*(?:が|の)?(?:支援|応援|購入|支持|[贊赞]助|[購购][買买]|[預预][購购]|付款))/
const campaignTotal =
  /\b(?:total (?:campaign )?(?:backers|buyers|supporters)|(?:backers|buyers) (?:in total|across)|total de (?:compradores|patrocinadores|mecenas))\b|総支援者|累計支援者|總[贊赞]助人/
const opinions =
  /\b(?:rated|ratings?|reviews?|reviewed|stars?|resenas?|opiniones|calificaciones|estrellas|valoraciones|opinaron|recomiendan)\b|レビュー|口コミ|评价|評價|評論|评论/
const minimumOnly = /\b(?:or more|o mas|at least|minimum pledge|desde|como minimo|a partir de)\b|起售|以上/
const moneySymbols: Record<string, string[]> = {
  USD: ['$', 'us$'],
  CAD: ['c$', 'ca$'],
  AUD: ['a$', 'au$'],
  MXN: ['mx$'],
  ARS: ['ar$'],
  EUR: ['€'],
  GBP: ['£'],
  JPY: ['¥', '円'],
  CNY: ['¥', '元', '人民币', 'rmb'],
  TWD: ['nt$', '元', '新台幣'],
  HKD: ['hk$'],
  KRW: ['₩', '원'],
  BRL: ['r$'],
  INR: ['₹'],
}
const currencies = new Set(Intl.supportedValuesOf('currency'))

function numberToken(value: string) {
  // Both 1.234,56 and 1,234.56 occur in citations. A three-digit group denotes thousands.
  return Number(value.replace(/[.,'](?=\d{3}(?:\D|$))/g, '').replace(',', '.'))
}

function evidence(item: MarketCase, quote: string) {
  if (campaignTotal.test(quote) || opinions.test(quote) || minimumOnly.test(quote)) return false
  const symbols = [item.currency.toLowerCase(), ...(moneySymbols[item.currency] || [])]
  let price = false,
    count = false
  for (const match of quote.matchAll(/\d{1,3}(?:[.,']\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?/g)) {
    const value = numberToken(match[0])
    const before = quote.slice(0, match.index).trimEnd()
    const after = quote.slice(match.index + match[0].length).trimStart()
    // Zeczec prints pledges before the slash, followed by the optional tier capacity.
    const zeczec = /已被[贊赞]助$/.test(before) && /^(?:\/\s*[\d,]+\s*)?次/.test(after)
    const labeled = zeczec || buyerLabel.test(before) || buyerCount.test(after)
    const priced = symbols.some((symbol) => {
      const left = before.slice(0, -symbol.length)
      // In “9800円 150人が購入”, 円 describes the previous number, not the count.
      const prefix = before.endsWith(symbol) && !(symbol === '$' && /[a-z]$/i.test(left))
      const suffix = after.startsWith(symbol)
      return (
        (prefix && !(labeled && /\d\s*$/.test(left))) ||
        (suffix && !(labeled && /^\s*\d/.test(after.slice(symbol.length))))
      )
    })
    if (priced) {
      // A second price makes the quoted tier ambiguous. Request a narrower excerpt.
      if (value !== item.amount) return false
      price = true
    } else if (labeled) {
      if (value !== item.buyers) return false
      count = true
    }
  }
  return price && count
}

function candidate(item: MarketCase, cutoff: string, asOf: string) {
  if (!item || textFields.some((k) => typeof item[k] !== 'string' || !item[k].trim())) return
  if (item.kind !== 'sales' && item.kind !== 'preorder') return
  if (!Number.isFinite(item.amount) || item.amount <= 0 || !currencies.has(item.currency)) return
  if (!Number.isSafeInteger(item.buyers) || item.buyers <= 0) return
  if (!validDate(item.date) || item.date < cutoff || item.date > asOf) return
  const origin = city(item.origin),
    destination = city(item.destination)
  if (
    !origin ||
    !destination ||
    origin === destination ||
    ['usa', 'us', 'eeuu', 'unitedstates', 'estadosunidos'].includes(destination)
  )
    return
  const source = publicSource(item.url)
  const business = item.businessUrl === undefined ? undefined : publicSource(item.businessUrl)
  if (!source || (item.businessUrl !== undefined && !business)) return
  const quote = fold(item.quote.replace(/(\d)[\u00a0\u202f](?=\d{3}\b)/g, '$1'))
  if (!evidence(item, quote)) return
  const kind =
    crowdfunding.test(source.host) || (business && crowdfunding.test(business.host)) || support.test(quote)
      ? ('preorder' as const)
      : item.kind
  return {
    item: { ...item, kind },
    source: source.id,
    identity: key(item.business) + '/' + key(item.product),
  }
}

/**
 * Only the origin is evidenced. No destination sales, ratings or currency conversions are inferred.
 * Documented purchases outrank commitments. Compare people at the price, then freshness.
 */
export function topCases(cases: MarketCase[], asOf: string): MarketCase[] {
  if (!validDate(asOf)) return []
  const anniversary = `${String(Number(asOf.slice(0, 4)) - 2).padStart(4, '0')}${asOf.slice(4)}`
  const cutoff = validDate(anniversary) ? anniversary : `${anniversary.slice(0, 8)}28`
  const ordered = cases
    .map((item) => candidate(item, cutoff, asOf))
    .filter((row) => row !== undefined)
    .sort(
      (a, b) =>
        Number(a.item.kind === 'preorder') - Number(b.item.kind === 'preorder') ||
        b.item.buyers - a.item.buyers ||
        b.item.date.localeCompare(a.item.date) ||
        a.source.localeCompare(b.source),
    )
  const selected: MarketCase[] = []
  const sources = new Set<string>(),
    identities = new Set<string>()
  for (const { item, source, identity } of ordered) {
    if (sources.has(source) || identities.has(identity)) continue
    selected.push(item)
    sources.add(source)
    identities.add(identity)
    if (selected.length === 10) break
  }
  return selected
}
