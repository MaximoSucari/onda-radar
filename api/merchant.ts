import { createHmac, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { cookie, ideaId, init, nonce, origin, post, read, redirect, send } from '../server/cloud-session.ts'

const cb = origin + '/api/merchant'
const scopes = ['write_products', 'write_inventory', 'write_files', 'read_locations']
const signIn = 'onda-store-login'
const owner = 'onda-store'
type Login = { state: string; back: string }
type Session = { store: string; id: string }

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
        cookie(res, owner, { store, id }, Math.min(28800, Number(grant.expires_in)))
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
    if (body.action !== 'live' || !ideaId(body.ideaId)) return send(res, { configured: false })
    const grant = await fetch('https://' + store + '/admin/oauth/access_token', {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: client,
        client_secret: secret,
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(9000),
    })
    const token = (await grant.json()).access_token
    if (!grant.ok || !token) throw Error()
    const sku = 'ONDA-' + ideaId(body.ideaId).toUpperCase()
    const response = await fetch('https://' + store + '/admin/api/2026-10/graphql.json', {
      method: 'POST',
      headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `query ReadOndaProduct($filter: String!) {
  shop { id name myshopifyDomain currencyCode plan { partnerDevelopment publicDisplayName } }
  productVariants(first: 2, query: $filter) {
    nodes { sku price inventoryQuantity inventoryPolicy
      product { id title description status handle publishedAt onlineStoreUrl
        media(first: 10) { nodes { status } }
      }
    }
  }
}`,
        variables: { filter: 'sku:"' + sku + '"' },
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(9000),
    })
    const { data, errors } = await response.json()
    if (
      !response.ok ||
      errors ||
      data?.shop?.id !== id ||
      data.shop.currencyCode !== 'USD' ||
      data.shop.myshopifyDomain !== store ||
      !data.productVariants.nodes.every((v: { sku: string }) => v.sku === sku)
    )
      throw Error()
    return send(res, { ...data, checkedAt: new Date().toISOString() })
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
