import { discoverMarkets } from './discover-markets.ts'
import { checkMarkets } from './market-check.ts'
import { catalog as marketCases } from '../src/markets.ts'
import { createServer, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { quoteRoutes } from './quotes.ts'
import { samples } from './samples.ts'
import { lookup, supply } from './supply.ts'
import { getState, startRun } from './research.ts'
import { signals, editorial } from './signals.ts'
import { prices } from './catalog.ts'
import { shopify } from './shopify.ts'
import { pilotRoutes, type PilotEngine } from './pilot.ts'
import { shopifyDraftRoutes, shopifyLive } from './shopify-draft.ts'
import { readShopProof } from './shop-proof.ts'
import { shiftRoutes } from './shift-routes.ts'
import { sideShift } from './sideshift.ts'
import type { Snapshot } from '../src/catalog.ts'

const port = Number(process.env.PORT || 4173)
const local = new Set(['127.0.0.1:' + port, 'localhost:' + port])
const dev = process.argv.includes('--dev')
function cached<T>(task: () => Promise<T>, ms: number) {
  let current: Promise<T> | undefined
  let expires = 0
  return () => {
    if (!current || Date.now() >= expires) {
      expires = Date.now() + ms
      current = task().catch((error) => {
        current = undefined
        throw error
      })
    }
    return current
  }
}
const catalog = cached(prices, 900000)
const liveDiscovery = cached(() => discoverMarkets(), 3600000)
const marketChecks = cached(() => checkMarkets(marketCases), 300000)
const snapshot = cached(async (): Promise<Snapshot> => {
  const [trends, news, quotes] = await Promise.all([signals(), editorial(), catalog()])
  return {
    feeds: [...news.feeds, ...trends.feeds],
    prices: quotes,
    checked: new Date().toISOString(),
    shopify: !!(process.env.SHOPIFY_STORE && process.env.SHOPIFY_ADMIN_TOKEN),
    sideShift: !!process.env.SIDESHIFT_API_KEY,
  }
}, 60000)

function json(res: ServerResponse, value: unknown, status = 200) {
  res
    .writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    .end(JSON.stringify(value))
}
const shift = shiftRoutes(json)
const quotes = quoteRoutes(json)
const pilotDir = process.env.ONDA_PILOT_DIR
const engineDir = process.env.ONDA_VENDURE_DIR || join(pilotDir || '.onda', 'vendure')
let engine: Promise<PilotEngine> | undefined
const pilots = pilotRoutes(json, pilotDir, () => {
  engine ??= import('./vendure.ts')
    .then(({ openEngine }) => openEngine(engineDir))
    .catch((error) => {
      engine = undefined
      throw error
    })
  return engine
})
const shopDraft = shopifyDraftRoutes(json)
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
}
const server = createServer(async (req, res) => {
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  if (
    !local.has(req.headers.host || '') ||
    (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
  )
    return json(res, {}, 403)
  try {
    const url = new URL(req.url || '/', 'http://localhost')
    if (url.pathname === '/api/discover' && req.method === 'GET') return json(res, await liveDiscovery())
    if (url.pathname === '/api/market-checks' && req.method === 'GET') return json(res, await marketChecks())
    const shopLookup = /^\/api\/shopify-live\/([a-f0-9]{12})$/.exec(url.pathname)
    if (shopLookup) {
      if (
        req.method !== 'POST' ||
        req.headers.origin !== 'http://' + req.headers.host ||
        req.headers['x-onda-store'] !== '1'
      )
        return json(res, {}, 403)
      if (!(await lookup(shopLookup[1]))) return json(res, { error: 'Producto desconocido.' }, 404)
      try {
        const live = await shopifyLive('ONDA-' + shopLookup[1].toUpperCase())
        return json(res, { ...live, checkedAt: new Date().toISOString() })
      } catch (err) {
        const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 502
        return json(
          res,
          {
            error:
              status === 409
                ? 'Revisá la autorización, el plan y la moneda de tu tienda en Shopify.'
                : 'No pudimos consultar Shopify. Volvé a conectar la tienda en Onda.',
          },
          status === 409 ? 409 : 502,
        )
      }
    }
    const proof = /^\/api\/store-proof\/([a-f0-9]{12})$/.exec(url.pathname)
    if (proof && req.method === 'GET') return json(res, await readShopProof(proof[1]))
    if (url.pathname === '/api/pilots' || url.pathname.startsWith('/api/pilots/'))
      return await pilots(req, res, url)
    if (url.pathname.startsWith('/api/shopify-draft')) return await shopDraft(req, res, url)
    if (url.pathname.startsWith('/api/quotes/')) return await quotes(req, res, url)
    if (url.pathname === '/oauth/callback' || url.pathname.startsWith('/api/shift/'))
      return await shift(req, res, url)
    if (url.pathname.startsWith('/api/supply/')) {
      const post = req.method === 'POST'
      if (!post && req.method !== 'GET') return json(res, {}, 405)
      if (
        post &&
        (req.headers.origin !== 'http://' + req.headers.host || req.headers['x-onda-supply'] !== '1')
      )
        return json(res, {}, 403)
      const detail = /^\/api\/supply\/([a-f0-9]{12})\/idea$/.exec(url.pathname)
      if (detail && !post) {
        const idea = await lookup(detail[1])
        return idea ? json(res, idea) : json(res, {}, 404)
      }
      if (url.pathname.endsWith('/samples')) {
        if (!post) return json(res, {}, 405)
        const data = await samples(url.pathname.slice('/api/supply/'.length, -'/samples'.length))
        return data ? json(res, data) : json(res, {}, 404)
      }
      const state = await supply(
        url.pathname.slice('/api/supply/'.length),
        post ? (url.searchParams.get('refresh') === '1' ? 'refresh' : 'start') : 'read',
      )
      return state ? json(res, state, post && state.running ? 202 : 200) : json(res, {}, 404)
    }
    if (url.pathname === '/api/research' && req.method === 'POST') {
      if (req.headers.origin !== 'http://' + req.headers.host || req.headers['x-onda-research'] !== '1')
        return json(res, {}, 403)
      startRun()
      return json(res, { running: true }, 202)
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, {}, 405)
    if (url.pathname === '/api/research')
      return json(res, await getState(url.searchParams.get('run') || undefined))
    if (url.pathname === '/api/radar') return json(res, await snapshot())
    if (url.pathname === '/api/sideshift') return json(res, await sideShift())
    if (url.pathname === '/api/shopify') {
      const sku = url.searchParams.get('sku')?.trim()
      if (!sku || sku.length > 255) return json(res, {}, 400)
      return json(res, await shopify(sku))
    }
    if (url.pathname.startsWith('/api/')) return json(res, {}, 404)
    if (vite) return vite.middlewares(req, res)
    const route = url.pathname === '/' ? '/index.html' : url.pathname
    if (!/^\/(assets\/)?[\w.-]+$/.test(route) || !mime[extname(route)]) return json(res, {}, 404)
    const file = await readFile('dist' + route).catch(() => null)
    if (!file) return json(res, {}, 404)
    res
      .writeHead(200, {
        'Content-Type': mime[extname(route)],
        'Content-Security-Policy':
          "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      })
      .end(file)
  } catch {
    json(res, { error: 'No se pudo consultar la integración. Revisá la conexión y los permisos.' }, 502)
  }
})
const vite = dev
  ? await (
      await import('vite')
    ).createServer({
      server: {
        fs: { deny: ['.env', '.env.*', '**/.git/**', '**/.onda/**', '**/nexo*/**', '*.{crt,pem}'] },
        middlewareMode: true,
        hmr: { server },
        watch: { ignored: ['**/.venv/**', '**/.onda/**', '**/.cache/**', '**/nexo*/**'] },
      },
    })
  : undefined
server.listen(port, '127.0.0.1', () => console.log('Onda en http://127.0.0.1:' + port))
