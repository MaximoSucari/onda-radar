import { createHmac, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { cookie, ideaId, init, nonce, origin, post, read, redirect, send } from '../server/cloud-session.ts'
import { shopifyCloud } from '../server/shopify-cloud.ts'

const cb = origin + '/api/merchant'
const scopes = ['write_products', 'write_inventory', 'write_files', 'read_locations']
const signIn = 'onda-store-login'
const owner = 'onda-store'
type Login = { state: string; back: string }
type Session = { store: string; id: string; session?: string }

export function validCallback(params: URLSearchParams, secret: string) {
  const p = new URLSearchParams(params)
  const supplied = p.get('hmac')
  const timestamp = Number(p.get('timestamp'))
  if (
    !supplied ||
    !/^[a-f0-9]{64}$/.test(supplied) ||
    !Number.isFinite(timestamp) ||
    Math.abs(Date.now() / 1000 - timestamp) > 300 ||
    new Set(p.keys()).size !== p.size
  )
    return false
  p.delete('hmac')
  p.sort()
  return timingSafeEqual(
    Buffer.from(supplied, 'hex'),
    createHmac('sha256', secret).update(p.toString()).digest(),
  )
}
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const {
    SHOPIFY_CLIENT_ID: client,
    SHOPIFY_CLIENT_SECRET: secret,
    SHOPIFY_STORE: store,
    SHOPIFY_SHOP_ID: id,
  } = process.env
  if (!init(req, res) || !client || !secret || !store || !id || !/^[a-z0-9-]+\.myshopify\.com$/.test(store))
    return send(res, { error: 'Shopify aún no está configurado.' }, 503)
  const url = new URL(req.url || '', origin)
  const p = url.searchParams
  if (req.method === 'GET') {
    if (p.has('code') || p.has('error')) {
      const pending = read<Login>(req, signIn)
      cookie(res, signIn, null, 0)
      const fail = () => redirect(res, (pending?.back || '/?sell=8bad003c3674') + '&access=failed')
      if (
        !pending ||
        !p.get('code') ||
        p.get('state') !== pending.state ||
        p.get('shop') !== store ||
        !validCallback(p, secret)
      )
        return fail()
      try {
        // Authorize only the store owner. Never expose the app's credentials or admin token to JS.
        const exchange = await fetch('https://' + store + '/admin/oauth/access_token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ client_id: client, client_secret: secret, code: p.get('code') }),
          redirect: 'error',
          signal: AbortSignal.timeout(10000),
        })
        const grant = await exchange.json()
        if (
          !exchange.ok ||
          !grant.access_token ||
          grant.associated_user?.account_owner !== true ||
          !scopes.every((s) => grant.scope?.split(',').includes(s)) ||
          !(grant.expires_in > 0)
        )
          return fail()
        cookie(res, owner, { store, id, session: nonce() }, Math.min(28800, Number(grant.expires_in)))
        return redirect(res, pending.back)
      } catch {
        return fail()
      }
    }
    if (!p.has('login') && p.get('shop') !== store)
      return send(res, { error: 'Ingresá desde la ficha del producto.' }, 400)
    const price = p.get('price') || ''
    const back =
      '/?sell=' +
      (ideaId(p.get('login')) || '8bad003c3674') +
      (/^[1-9]\d{0,5}(\.\d{1,2})?$/.test(price) ? '&price=' + price : '')
    const state = nonce()
    cookie(res, signIn, { state, back }, 600)
    return redirect(
      res,
      'https://' +
        store +
        '/admin/oauth/authorize?' +
        new URLSearchParams({
          client_id: client,
          scope: scopes.join(','),
          redirect_uri: cb,
          state,
          'grant_options[]': 'per-user',
        }),
    )
  }
  const body = await post(req, 'x-onda-store')
  if (!body) return send(res, { error: 'Solicitud inválida.' }, 403)
  const session = read<Session>(req, owner)
  if (body.action === 'logout') {
    cookie(res, owner, null, 0)
    return send(res, { connected: false })
  }
  if (session?.store !== store || session.id !== id)
    return send(
      res,
      { login: true, configured: false },
      body.action === 'live' || body.action === 'status' ? 200 : 401,
    )
  try {
    if (!session.session) {
      session.session = nonce()
      cookie(res, owner, session, 1800)
    }
    return send(res, await shopifyCloud(body, session.session))
  } catch (e) {
    const err = e as { status?: number; message?: string; uncertain?: boolean }
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 502
    return send(
      res,
      {
        error: err.status && err.message ? err.message : 'No se pudo verificar la tienda. Volvé a intentar.',
        uncertain: !!err.uncertain,
      },
      status,
    )
  }
}
