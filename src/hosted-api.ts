import { marketEntry, toIdea } from './markets.ts'
import current from '../data/ultimo-informe.json' with { type: 'json' }
import archive from '../data/archivo-usa.json' with { type: 'json' }
import checked from '../data/supplier-links.json' with { type: 'json' }
import { hostedPilots } from './hosted-pilots.ts'
import { availableOffers, type Vendor, type SupplierLink } from './supply.ts'

const catalog = import.meta.glob<Vendor[]>('../data/supply/*.json', { eager: true, import: 'default' })
const index = checked as Record<string, SupplierLink>
const { id, createdAt } = current
// Only the versioned snapshot and isolated browser stores exist on the public site.
// A missing endpoint must never fall through to a real integration.
export async function demoRequest(path: string, init?: RequestInit) {
  init?.signal?.throwIfAborted()
  const url = new URL(path, location.origin)
  const get = !init?.method || init.method === 'GET'
  const reply = (data: unknown, status = 200) => Response.json(data, { status })
  if (url.origin !== location.origin) return reply({}, 403)
  const route = url.pathname
  if (route.startsWith('/api/pilots')) return hostedPilots(url, init)
  if (get && route === '/api/research') {
    return reply({
      current,
      history: [{ id, createdAt }],
      running: false,
      stage: '',
      configured: false,
      remaining: 0,
      shopify: false,
      sideShift: false,
    })
  }
  const item = /^\/api\/supply\/([a-f0-9]{12})(\/idea)?$/.exec(route)
  if (item && (get || (init?.method === 'POST' && !item[2]))) {
    const entry = marketEntry(item[1])
    const idea = entry
      ? toIdea(entry)
      : (current.ideas.find((o) => o.id === item[1]) ?? archive.ideas.find((o) => o.id === item[1]))
    if (!idea) return reply({ error: 'Esta idea no está en el catálogo.' }, 404)
    if (item[2]) return reply(idea)
    const offers = catalog['../data/supply/' + idea.id + '.json'] ?? []
    const urls = offers.flatMap((v) => [v.url, ...v.sources])
    const links = Object.fromEntries(urls.filter((url) => index[url]).map((url) => [url, index[url]]))
    return reply({ offers: availableOffers(offers, links), running: false, links })
  }
  if (get && route === '/api/shift/status') return reply({ connected: false, writable: false })
  if (get && route === '/api/shopify-draft') return reply({ configured: false })
  if (get && /^\/api\/(store-proof|shift\/proof)\/[a-f0-9]{12}$/.test(route)) return reply({})
  return reply({ error: 'Esta acción requiere la instalación privada de Onda.' }, 403)
}
