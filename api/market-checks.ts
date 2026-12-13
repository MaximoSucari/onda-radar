import type { IncomingMessage, ServerResponse } from 'node:http'
import { checkMarkets } from '../server/market-check.ts'
import feed from '../data/markets.json' with { type: 'json' }

// Fixed public catalog only. Never forward request parameters, cookies or credentials.
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end('{}')
  if (req.url?.includes('?')) return res.writeHead(400).end('{}')
  const checks = await checkMarkets(feed.cases)
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=1800, stale-while-revalidate=300')
  res.end(JSON.stringify(checks))
}
