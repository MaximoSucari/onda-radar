import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'

export const origin = 'https://onda-radar.vercel.app'
export const nonce = () => randomBytes(32).toString('base64url')
export const ideaId = (value: unknown) =>
  typeof value === 'string' && /^[a-f0-9]{12}$/.test(value) ? value : ''
export function init(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Referrer-Policy', 'no-referrer')
  return (
    req.headers.host === new URL(origin).host && /^[0-9a-f]{64}$/.test(process.env.ONDA_SESSION_SECRET || '')
  )
}
export function send(res: ServerResponse, body: unknown, status = 200) {
  res.statusCode = status
  res.end(JSON.stringify(body))
}
export function redirect(res: ServerResponse, target: string) {
  res.writeHead(303, { Location: target }).end()
}
// Versioned, purpose-specific tickets work across stateless instances. Never sign caller URLs.
export function seal(purpose: string, data: unknown, seconds: number) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(process.env.ONDA_SESSION_SECRET!, 'hex'), iv)
  cipher.setAAD(Buffer.from('onda/v1/' + purpose))
  const value = cipher.update(JSON.stringify({ data, until: Date.now() + seconds * 1000 }), 'utf8')
  return Buffer.concat([iv, value, cipher.final(), cipher.getAuthTag()]).toString('base64url')
}
export function unseal<T>(purpose: string, raw: unknown): T | undefined {
  if (typeof raw !== 'string' || !/^[\w-]{40,40000}$/.test(raw)) return
  try {
    const b = Buffer.from(raw, 'base64url')
    if (b.toString('base64url') !== raw) return
    const d = createDecipheriv(
      'aes-256-gcm',
      Buffer.from(process.env.ONDA_SESSION_SECRET!, 'hex'),
      b.subarray(0, 12),
    )
    d.setAAD(Buffer.from('onda/v1/' + purpose))
    d.setAuthTag(b.subarray(-16))
    const ticket = JSON.parse(Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString())
    if (ticket.until > Date.now()) return ticket.data as T
  } catch {
    return
  }
}
export function read<T>(req: IncomingMessage, key: string) {
  const value = req.headers.cookie
    ?.split(/;\s*/)
    .find((v) => v.startsWith('__Host-' + key + '='))
    ?.split('=')[1]
  return unseal<T>(key, value)
}
export function cookie(res: ServerResponse, key: string, data: unknown, seconds: number) {
  const token = seconds ? seal(key, data, seconds) : ''
  if (token.length > 3900) throw Error('Cookie demasiado larga')
  res.appendHeader(
    'Set-Cookie',
    '__Host-' + key + '=' + token + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + seconds,
  )
}
export async function post(req: IncomingMessage, flag: string) {
  if (
    req.method !== 'POST' ||
    req.headers.origin !== origin ||
    req.headers[flag] !== '1' ||
    req.headers['content-type'] !== 'application/json'
  )
    return
  let body = (req as IncomingMessage & { body?: unknown }).body
  if (body === undefined) {
    const chunks: Buffer[] = []
    let size = 0
    for await (const part of req) {
      if ((size += part.length) > 45000) return
      chunks.push(part)
    }
    body = Buffer.concat(chunks).toString()
  }
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body)
    } catch {
      return
    }
  }
  if (
    body &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    Buffer.byteLength(JSON.stringify(body)) <= 45000
  )
    return body as Record<string, unknown>
}
