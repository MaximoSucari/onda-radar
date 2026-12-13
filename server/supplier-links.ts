import { lookup } from 'node:dns/promises'
import { get } from 'node:https'
import { BlockList, isIPv4 } from 'node:net'
import type { SupplierLink, Vendor } from '../src/supply.ts'
export { availableOffers } from '../src/supply.ts'
import { source } from './discovery.ts'

export type SupplierLinks = Record<string, SupplierLink>
type Listing = Pick<Vendor, 'url' | 'sources'>
type Page = { code: number; location?: string; text?: string }
type Probe = (url: URL, signal: AbortSignal) => Promise<Page>

const reserved = new BlockList()
for (const range of [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.88.99.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/3',
]) {
  const [base, bits] = range.split('/')
  reserved.addSubnet(base, +bits)
}
export function publicAddress(address: string) {
  return isIPv4(address) && !reserved.check(address)
}

// Pin the approved address through TLS. No cookies, credentials, proxy or unbounded response bodies.
async function request(url: URL, signal: AbortSignal): Promise<Page> {
  const { hostname, pathname, search } = url
  const { address } = await lookup(hostname, { family: 4 })
  signal.throwIfAborted()
  if (!publicAddress(address)) throw Error('Dirección privada')
  return new Promise((resolve, reject) => {
    get(
      {
        hostname: address,
        servername: hostname,
        path: pathname + search,
        family: 4,
        agent: false,
        signal,
        headers: {
          host: hostname,
          'user-agent': 'Onda/1.0 (supplier link check)',
          accept: 'text/html,application/xhtml+xml',
          'accept-encoding': 'identity',
        },
      },
      (res) => {
        const code = res.statusCode ?? 0
        if (
          code !== 200 ||
          !/^(text\/html|application\/xhtml\+xml)/i.test(res.headers['content-type'] ?? '')
        ) {
          resolve({ code, location: res.headers.location })
          res.destroy()
          return
        }
        let text = ''
        const limit = 384 * 1024
        res.setEncoding('utf8')
        res.on('data', (chunk: string) => {
          text += chunk
          if (text.length >= limit) {
            resolve({ code, text: text.slice(0, limit) })
            res.destroy()
          }
        })
        res.on('error', reject)
        res.on('end', () => resolve({ code, text }))
      },
    ).on('error', reject)
  })
}

function classify({ code, text = '' }: Page, home: boolean): Omit<SupplierLink, 'checkedAt'> {
  if ([404, 410].includes(code)) return { status: 'gone', code, reason: 'Página retirada' }
  if ([401, 403, 407, 429, 451].includes(code))
    return { status: 'blocked', code, reason: code === 429 ? 'Límite de consultas' : 'Acceso restringido' }
  const html = text.replace(
    /<!--[\s\S]*?(?:-->|$)|<(script|style|template)\b[^<>]*>[\s\S]*?(?:<\/\1>|$)/gi,
    ' ',
  )
  const headings = [...html.matchAll(/<(title|h1|h2)\b[^<>]*>([\s\S]{0,2000}?)<\/\1>/gi)]
    .slice(0, 4)
    .map((m) =>
      m[2]
        .replace(/<[^<>]*>/g, ' ')
        .replace(/&nbsp;|\s+/gi, ' ')
        .trim(),
    )
  if (
    headings.some((h) =>
      /just a moment|checking your browser|verify (?:you|that you)|captcha|access denied|attention required|are you (?:a robot|human)|security check|robot or human/i.test(
        h,
      ),
    )
  )
    return { status: 'blocked', code, reason: 'Requiere verificación en navegador' }
  if (code !== 200) return { status: 'unknown', code, reason: 'Respuesta no concluyente' }
  if (home) return { status: 'gone', code, reason: 'Redirige al inicio' }
  if (!html.trim()) return { status: 'unknown', code, reason: 'Sin página HTML' }
  const removed =
    /\b(?:page|product|item|listing) (?:is |was |has been |has |you requested )?(?:not found|permanently unavailable|removed|discontinued|no longer (?:available|exists|sold))\b|\b(?:can(?:not|['’]t)|could(?:n['’]t| not)) find (?:the |this |that )?(?:page|product)|\b(?:page|product) (?:does(?:n['’]t| not) exist|is gone)|página no encontrada|producto (?:retirado|discontinuado)/i
  if (
    headings.some(
      (h) =>
        /^(?:error\s*)?404(?:$|\s*[|:.–—-]|\s+(?:error|not found))|^not found\b|\bdiscontinued\b/i.test(h) ||
        removed.test(h),
    ) ||
    removed.test(
      html
        .replace(/<[^<>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 600),
    )
  )
    return { status: 'gone', code, reason: 'La página informa que la ficha fue retirada' }
  return { status: 'ok', code }
}

const homepage = /^\/(?:(?:[a-z]{2}(?:-[a-z]{2})?)(?:\/|$))?(?:(?:home|index(?:\.html?)?)\/?)?$/i
async function inspect(initial: URL, probe: Probe): Promise<SupplierLink> {
  const checkedAt = new Date().toISOString()
  const timeout = AbortSignal.timeout(8000)
  const aborted = new Promise<never>((_, reject) =>
    timeout.addEventListener('abort', () => reject(timeout.reason), { once: true }),
  )
  try {
    let url = initial
    for (let hop = 0; hop <= 4; hop++) {
      const page = await Promise.race([probe(url, timeout), aborted])
      if (![301, 302, 303, 307, 308].includes(page.code) || !page.location) {
        const home = hop > 0 && !homepage.test(initial.pathname) && homepage.test(url.pathname)
        return { ...classify(page, home), checkedAt }
      }
      const next = new URL(page.location, url)
      if (
        !source(next.href) ||
        next.hostname.replace(/^www\./, '') !== initial.hostname.replace(/^www\./, '')
      )
        break
      url = next
    }
    return { status: 'unknown', checkedAt, reason: 'Redirección sin verificar' }
  } catch {
    return {
      status: 'unknown',
      checkedAt,
      reason: timeout.aborted ? 'Tiempo de espera agotado' : 'No se pudo conectar',
    }
  }
}

export function supplierUrls(offers: Listing[]) {
  return [...new Set(offers.flatMap((v) => [v.url, ...v.sources]))].filter((url) => source(url))
}

// Only validated catalog/discovery entries are accepted. No URL endpoint or user-controlled request options.
export async function checkSupplierLinks(offers: Listing[], probe: Probe = request): Promise<SupplierLinks> {
  const groups = new Map<string, string[]>()
  for (const url of supplierUrls(offers)) {
    const host = new URL(url).hostname.replace(/^www\./, '')
    if (!groups.has(host)) groups.set(host, [])
    groups.get(host)!.push(url)
  }
  const links: SupplierLinks = {}
  const queue = groups.values()
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (const urls of queue) {
        for (const raw of urls) links[raw] = await inspect(new URL(raw), probe)
      }
    }),
  )
  return links
}

export function mergeLinks(previous: SupplierLinks, fresh: SupplierLinks) {
  const links = { ...previous }
  for (const [url, check] of Object.entries(fresh)) {
    const last = links[url]
    // Do not reintroduce a removed page due to a later transient outage or rate limit.
    if (last?.status === 'gone' && (check.status === 'unknown' || check.status === 'blocked')) continue
    if (
      !last ||
      last.checkedAt <= check.checkedAt ||
      (check.status === 'gone' && (last.status === 'unknown' || last.status === 'blocked'))
    )
      links[url] = check
  }
  return links
}
