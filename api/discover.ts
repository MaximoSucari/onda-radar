import type { IncomingMessage, ServerResponse } from 'node:http'
import { discoverMarkets } from '../server/discover-markets.ts'

// No user-supplied requests or API keys. Share the result for an hour at the edge.
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end('{}')
  if (req.url?.includes('?')) return res.writeHead(400).end('{}')
  try {
    const result = await discoverMarkets()
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=3600, stale-while-revalidate=300')
    res.end(JSON.stringify(result))
  } catch {
    res.writeHead(503).end('{}')
  }
}
