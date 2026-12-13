import type { MarketCase } from '../src/arbitrage.ts'

export type MarketCheck = {
  status: 'ok' | 'changed' | 'unavailable'
  checkedAt: string
  code?: number
  reason?: string
  currency?: string
  amount?: number
  buyers?: number
}
export type MarketChecks = Record<string, MarketCheck>
type Target = Pick<MarketCase, 'url' | 'currency' | 'amount' | 'buyers'>
type Tier = Pick<Target, 'amount' | 'buyers'>
type Probe = (url: string, init: RequestInit) => Promise<Response>

// Restrict requests to public project routes on these three hosts. Never follow redirects.
const platforms = [
  { url: /^https:\/\/www\.zeczec\.com\/projects\/[a-z0-9_-]+\/?$/, currency: 'TWD', tiers: zeczec },
  {
    url: /^https:\/\/www\.verkami\.com\/locale\/es\/projects\/\d+-[a-z0-9_-]+\/?$/,
    currency: 'EUR',
    tiers: verkami,
  },
  { url: /^https:\/\/camp-fire\.jp\/projects\/\d+\/view\/?$/, currency: 'JPY', tiers: campfire },
]

function visibleText(fragment: string) {
  return fragment
    .replace(/<[^<>]*>/g, ' ')
    .replace(/&(?:nbsp|thinsp|#160|#xA0);/gi, ' ')
    .replace(/&(?:euro|#8364|#x20ac);/gi, '€')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
}

function hasClass(tag: string, name: string) {
  return /\sclass=["']([^"']*)["']/i.exec(tag)?.[1].split(/\s+/).includes(name)
}

// Stop at the matching closing div. An incomplete card may never borrow another card's count.
function* cards(html: string, className: string) {
  const stack: (number | undefined)[] = []
  for (const m of html.matchAll(/<\/?div\b[^<>]*>/gi)) {
    if (m[0][1] === '/') {
      const start = stack.pop()
      if (start !== undefined) yield html.slice(start, m.index)
    } else {
      stack.push(hasClass(m[0], className) ? m.index + m[0].length : undefined)
    }
  }
}

export function campfire(html: string) {
  const tiers: Tier[] = []
  for (const card of cards(html, 'info-area')) {
    // The description often includes a second, higher retail price.
    let amount: string | undefined, buyers: string | undefined
    for (const p of card.matchAll(/(<p\b[^<>]*>)([\s\S]*?)<\/p>/gi)) {
      if (hasClass(p[1], 'price')) amount = /^([\d,]+)\s*円$/.exec(visibleText(p[2]))?.[1]
      if (hasClass(p[1], 'patrons')) buyers = /^支援者\s*:\s*([\d,]+)\s*人$/.exec(visibleText(p[2]))?.[1]
    }
    if (amount && buyers)
      tiers.push({ amount: Number(amount.replaceAll(',', '')), buyers: Number(buyers.replaceAll(',', '')) })
  }
  return tiers
}

function verkami(html: string) {
  const tiers: Tier[] = []
  for (const header of cards(html, 'reward__header')) {
    const prices = [...cards(header, 'reward__amount')]
    const backers = [...cards(header, 'reward__backers')]
    if (prices.length !== 1 || backers.length !== 1) continue
    const price = /^([\d.]+(?:,\d{1,2})?)\s*€$/.exec(visibleText(prices[0]))
    const count = /(?:^|\s)([\d.]+)\s+mecenas\b/i.exec(visibleText(backers[0]))
    if (price && count)
      tiers.push({
        amount: Number(price[1].replaceAll('.', '').replace(',', '.')),
        buyers: Number(count[1].replaceAll('.', '')),
      })
  }
  return tiers
}

function zeczec(html: string) {
  const tiers: Tier[] = []
  // A discount block lists the reward, retail and savings in that order, followed by
  // the optional stock remaining and the support count. The denominator is capacity.
  const pattern =
    /NT\$\s*([\d,]+)\s+\d+(?:\.\d+)?\s*折\s+預定售價\s*NT\$\s*[\d,]+\s*,\s*現省\s*NT\$\s*[\d,]+\s+(?:剩餘\s*\d+\s*份\s*)?已被贊助\s*([\d,]+)\s*(?:\/\s*[\d,]+\s*)?次/g
  for (const match of visibleText(html).matchAll(pattern)) {
    tiers.push({ amount: Number(match[1].replaceAll(',', '')), buyers: Number(match[2].replaceAll(',', '')) })
  }
  return tiers
}

const maxBytes = 2 * 1024 * 1024

export async function readMarketHtml(response: Response) {
  if (!response.body) return ''
  const reader = response.body.getReader()
  const utf8 = new TextDecoder()
  let html = '',
    bytes = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxBytes) return ''
      html += utf8.decode(value, { stream: true })
    }
  } finally {
    await reader.cancel()
  }
  return html + utf8.decode()
}

export function visibleMarketHtml(html: string) {
  return html.replace(
    /<!--[\s\S]*?(?:-->|$)|<(script|style|template|noscript)\b[^<>]*>[\s\S]*?(?:<\/\1>|$)/gi,
    ' ',
  )
}

async function inspect(
  item: Target,
  platform: (typeof platforms)[number],
  probe: Probe,
): Promise<MarketCheck> {
  const checkedAt = new Date().toISOString()
  const unavailable = (reason: string, code?: number): MarketCheck => ({
    status: 'unavailable',
    checkedAt,
    reason,
    code,
  })
  const signal = AbortSignal.timeout(12000)
  try {
    const response = await probe(item.url, {
      signal,
      redirect: 'manual',
      credentials: 'omit',
      headers: {
        accept: 'text/html,application/xhtml+xml',
        'user-agent': 'Onda/1.0 (public campaign check)',
      },
    })
    const code = response.status
    if (
      code !== 200 ||
      !/^(?:text\/html|application\/xhtml\+xml)\b/i.test(response.headers.get('content-type') ?? '')
    ) {
      await response.body?.cancel()
      return unavailable(code === 200 ? 'Se esperaba una página HTML' : 'HTTP ' + code, code)
    }
    const html = visibleMarketHtml(await readMarketHtml(response))
    const tiers = platform
      .tiers(html)
      .filter(
        (t) => Number.isFinite(t.amount) && t.amount > 0 && Number.isSafeInteger(t.buyers) && t.buyers >= 0,
      )
    if (!tiers.length) return unavailable('No se pudieron leer las recompensas', code)
    const match = tiers.find(
      (t) => platform.currency === item.currency && t.amount === item.amount && t.buyers === item.buyers,
    )
    if (match) return { status: 'ok', checkedAt, code, currency: platform.currency, ...match }
    return {
      status: 'changed',
      checkedAt,
      code,
      reason: 'Ninguna recompensa leída coincide en moneda, importe y apoyos',
    }
  } catch {
    return unavailable(signal.aborted ? 'Tiempo de espera agotado' : 'No se pudo leer la página')
  }
}

/** Independent read-only probes, serialized per host. No proof of shipment or completed sale. */
export async function checkMarkets(cases: readonly Target[], probe: Probe = fetch): Promise<MarketChecks> {
  const targets = new Map(cases.map((item) => [item.url, item]))
  const reports = new Map<string, MarketCheck>()
  await Promise.all(
    platforms.map(async (platform) => {
      for (const item of targets.values()) {
        if (platform.url.test(item.url)) reports.set(item.url, await inspect(item, platform, probe))
      }
    }),
  )
  return Object.fromEntries(
    [...targets.keys()].map((url) => [
      url,
      reports.get(url) ?? {
        status: 'unavailable',
        checkedAt: new Date().toISOString(),
        reason: 'URL de campaña no admitida',
      },
    ]),
  )
}
