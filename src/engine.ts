import {
  ideas,
  markets,
  emerging,
  spinOff,
  type Evidence,
  type Snapshot,
  type Market,
  type Idea,
  type Lead,
} from './catalog.ts'
import type { Opportunity } from './research.ts'

export const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
const recent = (date: string | undefined, now: number, days: number) => {
  const age = now - Date.parse(date || '')
  return age >= -86400000 && age < days * 86400000
}
export const money = (value: number, market: Market) =>
  new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: markets[market].code,
    currencyDisplay: 'narrowSymbol',
    maximumFractionDigits: market === 'ar' || Number.isInteger(value) ? 0 : 2,
  }).format(value)
export const showDate = (s?: string) =>
  s
    ? new Date(s).toLocaleDateString('es-AR', {
        month: 'short',
        ...(s.length > 7 ? { day: 'numeric' } : {}),
        year: 'numeric',
        timeZone: 'UTC',
      })
    : 'Sin fecha'
export function resolve(lead: Lead, snapshot?: Snapshot) {
  const live = lead.key ? snapshot?.prices[lead.key] : undefined
  return { ...lead, cost: live?.value ?? lead.cost, live }
}
function canonical(url: string) {
  const u = new URL(url)
  u.hash = ''
  for (const key of [...u.searchParams.keys()])
    if (/^utm_|^(fbclid|gclid)$/.test(key)) u.searchParams.delete(key)
  u.searchParams.sort()
  return u.href.replace(/\/$/, '')
}
function unique(items: Evidence[]) {
  const urls = new Set<string>()
  return items.filter((i) => {
    const url = canonical(i.url)
    if (urls.has(url)) return false
    urls.add(url)
    return true
  })
}
export function rank(market: Market, snapshot?: Snapshot, manual: Evidence[] = [], now = Date.now()) {
  const feedItems: Evidence[] = (snapshot?.feeds || []).flatMap((f) =>
    f.items.map((i) => ({ ...i, source: f.name, from: 'rss' as const })),
  )
  const incoming = unique([...feedItems, ...manual].filter((i) => !i.date || recent(i.date, now, 45)))
  const text = (item: Evidence) => normalize([item.title, ...(item.tags ?? [])].join(' '))
  const swimsuit = /bikini|biquini|swimwear|traje de bano|mallas? de bano|moda praia|look de praia/
  const extra = emerging.flatMap((rule) => {
    const match = incoming.find((i) => i.date && swimsuit.test(text(i)) && rule.pattern.test(text(i)))
    return match ? [spinOff(rule, match)] : []
  })
  return [...ideas, ...extra]
    .map((idea) => {
      const supply = resolve(idea[market], snapshot)
      const matches = incoming.filter(
        (i) =>
          idea.pattern.test(text(i)) &&
          (idea.category === 'Accesorios' ||
            swimsuit.test(text(i)) ||
            /croche|enteriza|swimsuit/.test(text(i))),
      )
      const evidence = unique([...matches, ...idea.sources]).sort(
        (a, b) => Date.parse(b.date || '1970') - Date.parse(a.date || '1970'),
      )
      const sourceCount = new Set(evidence.map((i) => i.source)).size
      const parts = {
        'Fuentes distintas': Math.min(3, sourceCount) * 10,
        Actualidad: recent(evidence[0]?.date, now, 14) ? 20 : recent(evidence[0]?.date, now, 90) ? 12 : 5,
        'Origen externo': idea.region && idea.region !== market.toUpperCase() ? 10 : 0,
        Abastecimiento:
          supply.match === 'base' && supply.live?.available !== false
            ? supply.live
              ? 30
              : 24
            : supply.match === 'similar'
              ? 10
              : 5,
        'Señal reciente': matches.some((i) => i.from === 'rss' && i.date) ? 10 : 0,
      }
      return { idea, evidence, parts, supply, score: Object.values(parts).reduce((sum, n) => sum + n, 0) }
    })
    .sort((a, b) => b.score - a.score)
}
export type Ranked = ReturnType<typeof rank>[number]

export type Model = {
  price: number
  cost: number
  shipping: number
  extras: number
  cac: number
  fixed: number
  overhead: number
  lot: number
  stock: number
  incoming: number
  leadDays: number
  safety: number
  sales: number[]
  sku: string
  reported: string
  incomplete?: boolean
  mode: 'stock' | 'pod' | 'operation'
  capacity?: number
  validated: boolean
  rights: boolean
  quality: boolean
  clips: { spend: number; orders: number }[]
}
export type Project = {
  comparison?: { input: import('./supply.ts').Inputs; url: string; vendor: string }
  key: string
  market: Market
  idea: Idea
  evidence: Evidence[]
  supply: ReturnType<typeof resolve>
  model: Model
}
export const projectKey = (item: Idea, market: Market) => market + '-' + item.id

function resource(o: Opportunity): Lead {
  const search = {
    Producto: [
      'Buscar mayoristas en EE. UU.',
      'US wholesale suppliers minimum order',
      'Compará dos cotizaciones por el mismo volumen, con flete y plazos. Verificá el mínimo antes de pedir una muestra.',
    ],
    Servicio: [
      'Buscar recursos para la prestación',
      'US service providers rates',
      'Confirmá cobertura, disponibilidad y tarifa por hora. Incluí el tiempo de preparación y seguimiento.',
    ],
    Software: [
      'Buscar herramientas e integraciones',
      'API pricing documentation',
      'Revisá el costo por uso, los límites y el acceso a datos. Probá la integración con datos de ejemplo.',
    ],
  }[o.kind]
  const terms = (o.sourcing.trim() || o.en).split(/\s+/).slice(0, 10).join(' ')
  const params = new URLSearchParams({ q: terms + ' ' + search[1], gl: 'us', hl: 'en' })
  return { name: search[0], url: 'https://www.google.com/search?' + params, note: search[2], match: 'quote' }
}

export function prepareBusiness(o: Opportunity): Project {
  const lead = resource(o)
  const evidence: Evidence[] = o.evidence.map(({ title, url, date, source, channel }) => ({
    title,
    url,
    date,
    source,
    ...(channel === 'RSS' ? { from: 'rss' as const } : {}),
  }))
  const idea: Idea = {
    id: o.id,
    business: o,
    title: o.title,
    en: o.en,
    category: o.sector,
    tile: -1,
    origin: markets.us.name,
    flag: markets.us.flag,
    region: 'US',
    summary: o.offer,
    hook: o.hook,
    hookEN: o.hook,
    sources: evidence,
    pattern: /(?!)/,
    us: lead,
    ar: lead,
    prices: [o.price, 0],
    generated: true,
  }
  const project = prepare({ idea, evidence, supply: resolve(lead) }, 'us')
  const physical = o.kind === 'Producto'
  project.model = {
    ...project.model,
    shipping: 0,
    extras: 0,
    cac: 0,
    fixed: 0,
    lot: 1,
    leadDays: 0,
    safety: 0,
    sales: [0, 0, 0, 0],
    incomplete: true,
    mode: physical ? 'stock' : 'operation',
    sku: physical ? project.model.sku : '',
    reported: physical ? 'Sin historial de ventas' : 'Capacidad por confirmar',
  }
  return project
}

export function prepare(row: Pick<Ranked, 'idea' | 'evidence' | 'supply'>, market: Market): Project {
  const { idea, evidence, supply } = row
  const us = market === 'us'
  const cost = supply.match === 'base' && supply.live?.available !== false ? (supply.cost ?? 0) : 0
  const pod = us && supply.match === 'base' && supply.name === 'Printful'
  return {
    key: projectKey(idea, market),
    market,
    idea,
    evidence,
    supply,
    model: {
      price: idea.prices[us ? 0 : 1],
      cost,
      shipping: us ? (supply.key === '667' ? 4.69 : 5) : 4500,
      extras: us ? 5 : 4000,
      cac: us ? 15 : 7500,
      overhead: 0,
      fixed: us ? 200 : 150000,
      lot: pod ? 1 : Math.max(6, cost ? Math.ceil((supply.minimum ?? 0) / cost) : 0),
      stock: 0,
      incoming: 0,
      leadDays: 10,
      safety: 3,
      sales: [2, 3, 5, 6],
      sku: 'ONDA-' + idea.id.toUpperCase(),
      reported: 'Ejemplo simulado',
      mode: pod ? 'pod' : 'stock',
      validated: false,
      rights: false,
      quality: false,
      clips: [
        { spend: 0, orders: 0 },
        { spend: 0, orders: 0 },
      ],
    },
  }
}
export function financials(m: Model, lead: Lead) {
  const valid = m.cost > 0 && m.price > 0
  const before = Math.round((m.price - m.cost - m.shipping - m.extras) * 100) / 100
  const profit = Math.round((before - m.cac) * 100) / 100
  const lot = Math.max(1, m.lot)
  const enough = lot * m.cost >= (lead.minimum ?? 0)
  const breakeven = valid && profit > 0 ? Math.ceil((m.fixed + (m.overhead ?? 0)) / profit) : null
  return {
    valid,
    before,
    profit,
    breakeven,
    enough,
    lot,
    margin: valid ? (100 * profit) / m.price : 0,
    lotCost: Math.round(lot * m.cost * 100) / 100,
  }
}
export function forecast(m: Model, lead: Lead) {
  const weekly = m.sales.reduce((a, v, i) => a + v * (i + 1), 0) / 10
  const daily = weekly / 7
  const point = Math.ceil(daily * (m.leadDays + m.safety))
  const target = Math.ceil(daily * (m.leadDays + m.safety + 7))
  const position = m.stock + m.incoming
  const min = m.cost ? Math.ceil((lead.minimum || 0) / m.cost) : 0
  return {
    weekly,
    point,
    position,
    cover: daily > 0 ? Math.max(m.stock, 0) / daily : null,
    reorder: m.mode === 'stock' && daily > 0 && position <= point ? Math.max(min, target - position) : 0,
  }
}
export function review(m: Model, lead: Lead) {
  const f = financials(m, lead)
  return m.clips.map(({ orders, spend }) => {
    const net = orders * f.before - spend - (m.fixed + (m.overhead ?? 0)) / 2
    const result =
      !m.rights || !m.quality
        ? 'Revisar derechos y contenido'
        : !f.valid || !m.validated || !f.enough
          ? m.mode === 'operation'
            ? 'Validar costos y operación'
            : 'Validar costos y producto'
          : orders < 5
            ? 'Datos insuficientes'
            : net <= 0
              ? 'Frenar y revisar'
              : 'Candidata a otra prueba'
    return { result, net: f.valid ? net : null, cac: orders ? spend / orders : null }
  })
}

function businessCopy(o: Opportunity, m: Model) {
  const consultation = {
    Producto: `Could you quote ${m.lot} ${m.lot === 1 ? 'unit' : 'units'} for the US market? Please include the minimum order, sample cost, lead time, shipping terms, and return policy.`,
    Servicio:
      'What availability, hourly rates and coverage could you offer for a small US pilot? Please include setup time, cancellation terms and any additional fees.',
    Software:
      'Can we test your integration with sample data? Please share documentation, sandbox access requirements, usage limits, data retention terms and pricing for a US pilot.',
  }[o.kind]
  const demo = {
    Producto:
      'Show the tested product solving one specific problem. For B, demonstrate how to use it and address a buying concern.',
    Servicio:
      'Show the steps from booking to completion with a staged example. For B, explain what is included and how to schedule a visit or session.',
    Software:
      'Record a real walkthrough with fictional data. For B, compare the manual workflow with the prototype and show where a person reviews the result.',
  }[o.kind]
  const next = {
    Producto: 'Join the waitlist.',
    Servicio: 'Request a pilot session.',
    Software: 'Request a demo.',
  }[o.kind]
  return {
    subject:
      (o.kind === 'Producto' ? 'Sample and pricing request' : 'Pilot availability and pricing') +
      ' · ' +
      o.en,
    body: `Hello! We’re evaluating resources for ${o.en} (${o.sourcing}). ${consultation} This is an inquiry only. Thank you!`,
    creator: `Two vertical videos, 15–20 seconds each, for a US audience. A — open with “${o.hook}” ${demo} End with “${next}” Clearly disclose the partnership. Use only verified claims and obtain written rights for paid use.`,
    next,
  }
}

export function drafts(p: Project) {
  const { market, idea, model: m, supply } = p
  const business = idea.business
  const copy = business && businessCopy(business, m)
  const place = markets[market].city,
    us = market === 'us'
  const name = us ? idea.en : idea.title
  const hook = us ? idea.hookEN : idea.hook
  const subject = us ? 'Sample and pricing request · ' + name : 'Consulta de muestra y precio · ' + name
  const body = us
    ? `Hello! We’re testing a ${name.toLowerCase()} for Miami. Could you confirm availability for ${m.lot} ${m.lot === 1 ? 'unit' : 'units'}, sample cost, minimum order, sizes, lead time, shipping to Miami and returns? Please include the full delivered price and any artwork requirements. This is a quote request only. Thank you!`
    : `¡Hola! Estamos evaluando este producto para ${place} (${name}). ¿Nos confirman disponibilidad para ${m.lot} ${m.lot === 1 ? 'unidad' : 'unidades'}, talles, costo de muestra, mínimo, plazo, cambios y precio final con impuestos y envío a CABA? Es una consulta de cotización sin compromiso. ¡Gracias!`
  const creator = us
    ? `Two vertical videos, 15–20 seconds each, for adults in Miami. Film the approved sample in natural light. A — open with “${hook}” and show the detail. B — answer a real size or material question, then show the item in use. End with “Join the waitlist”. Disclose the partnership clearly. No unverified claims. Request written paid usage rights before boosting.`
    : `Dos videos verticales de 15 a 20 segundos para adultos en ${place}. Filmá la muestra aprobada con luz natural. A — empezá con “${hook}” y mostrá el detalle. B — respondé una duda de tamaño o material y mostrá el uso. Cerrá con “Sumate a la lista”. Aclará la colaboración. Evitá promesas sin verificar. Pactá por escrito los derechos de pauta.`
  const plan = financials(m, supply)
  return {
    experiment: business
      ? { source: p.evidence[0]?.url ?? '', hypothesis: business.pilot }
      : us
        ? {
            source:
              'https://www.miamiandbeaches.com/getmedia/76091a1b-d61a-4db5-9dce-c0015c628830/2026_June_3_State_of_the_Industry.pdf#page=29',
            hypothesis:
              'Probá con adultos que preparan un viaje a Miami frente a residentes que van a la playa. Mantené el mismo precio por segmento y medí reservas. Confirmá que la entrega llegue antes del viaje.',
          }
        : {
            source:
              'https://buenosaires.gob.ar/gcaba_historico/noticias/inicio-de-la-temporada-de-verano-de-las-piletas-publicas-portenas',
            hypothesis:
              'Probá con adultos que usan piletas en la ciudad frente a quienes preparan vacaciones en la costa. Mantené el precio y compará reservas por talle con la misma fecha de entrega.',
          },
    request: {
      supplier: supply.name,
      source: supply.url,
      subject: copy?.subject ?? subject,
      body: copy?.body ?? body,
    },
    creator: copy?.creator ?? creator,
    ...(m.mode === 'operation' && business && copy
      ? {
          offer: {
            status: 'DRAFT',
            title: business.en,
            description: business.hook,
            price: m.price,
            currency: 'USD',
            callToAction: copy.next,
            weeklyCapacity: m.capacity || null,
          },
        }
      : {}),
    shopify: {
      status: 'DRAFT',
      title: name,
      sku: m.sku,
      price: m.price,
      currency: markets[market].code,
      description: hook,
    },
    ads: ['TikTok', 'Instagram'].map((channel, i) => ({
      channel,
      status: 'DRAFT',
      copy: copy
        ? (i === 0 ? hook : 'See how ' + name + ' works.') + ' ' + copy.next
        : (i === 0
            ? hook
            : us
              ? 'See the fit and details up close.'
              : 'Mirá de cerca la forma y los detalles.') +
          (us ? ' Join the waitlist.' : ' Sumate a la lista.'),
      utm:
        'utm_source=' +
        channel.toLowerCase() +
        '&utm_medium=paid_social&utm_campaign=' +
        p.key +
        '&utm_content=' +
        ['a', 'b'][i],
    })),
    economics: plan.valid ? plan : null,
    forecast: m.mode === 'operation' || m.incomplete ? null : forecast(m, supply),
    review: review(m, supply),
  }
}

export function coverage(market: Market, snapshot?: Snapshot) {
  const items = ideas
    .map((i) => resolve(i[market], snapshot))
    .filter((s) => s.match === 'base' && s.live?.available)
  return { total: ideas.length, priced: items.length, suppliers: [...new Set(items.map((s) => s.name))] }
}

// Shopify expects the price in the currency of the destination shop.
// Draft + false keep a new product out of the storefront after manual import.
export function shopifyCSV(p: Project) {
  if (p.model.mode === 'operation') throw new Error('Usá la ficha de oferta para este proyecto.')
  const card = drafts(p).shopify
  const columns = [
    'Title',
    'URL handle',
    'Description',
    'Published on online store',
    'Status',
    'SKU',
    'Option1 name',
    'Option1 value',
    'Price',
  ]
  const fields = [
    card.title,
    'onda-' + p.key,
    card.description,
    'false',
    'draft',
    card.sku,
    'Title',
    'Default Title',
    card.price.toFixed(2),
  ]
  const quote = (raw: string) => {
    const value = raw.replace(/[\r\n\t]/g, ' ').trim()
    if (/^[=+@-]/.test(value)) throw new Error('Revisá el SKU en Stock. Usá una letra o un número al inicio.')
    return '"' + value.replace(/"/g, '""') + '"'
  }
  return columns.join(',') + '\n' + fields.map(quote).join(',') + '\n'
}
