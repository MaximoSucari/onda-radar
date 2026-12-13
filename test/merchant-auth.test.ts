import { strict as assert } from 'node:assert'
import { createHmac } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { test, type TestContext } from 'node:test'
import handler, { validCallback } from '../api/merchant.ts'
import { origin, read, seal } from '../server/cloud-session.ts'

const now = Date.UTC(2026, 11, 13, 12)
const store = 'sample-shop.myshopify.com'
const id = 'gid://shopify/Shop/123'
const secret = 'mock-merchant-secret'
const client = 'test-merchant-client'
const idea = '012345abcdef'
const code = 'test-grant-code'
const scopes = 'write_products,write_inventory,write_files,read_locations'
const pending = '__Host-onda-store-login='
const owner = '__Host-onda-store='
const back = '/?sell=' + idea + '&price=31.50'
const sign = (text: string) => createHmac('sha256', secret).update(text).digest('hex')

function callback(state: string, shop = store, delta = 0) {
  const timestamp = now / 1000 + delta
  // Sign a canonical string independently and deliberately send fields out of order.
  const hmac = sign('code=' + code + '&shop=' + shop + '&state=' + state + '&timestamp=' + timestamp)
  return new URLSearchParams({ timestamp: String(timestamp), shop, hmac, state, code })
}

function fixture(t: TestContext) {
  t.mock.method(Date, 'now', () => now)
  t.mock.property(process, 'env', {
    ONDA_SESSION_SECRET: 'c3'.repeat(32),
    SHOPIFY_CLIENT_ID: client,
    SHOPIFY_CLIENT_SECRET: secret,
    SHOPIFY_STORE: store,
    SHOPIFY_SHOP_ID: id,
  })
  const remote = {
    status: 200,
    calls: [] as { url: string; method?: string; redirect?: string; body: unknown }[],
    grant: {
      access_token: 'mock-merchant-token',
      associated_user: { account_owner: true },
      scope: scopes,
      expires_in: 36000,
    } as Record<string, unknown>,
  }
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, options?: RequestInit) => {
    remote.calls.push({
      url: String(url),
      method: options?.method,
      redirect: options?.redirect,
      body: JSON.parse(String(options?.body ?? 'null')),
    })
    if (String(url) !== 'https://' + store + '/admin/oauth/access_token') throw Error('Unexpected request')
    return Response.json(remote.grant, { status: remote.status })
  })
  t.after(() => {
    for (const request of remote.calls)
      assert.deepEqual(request, {
        url: 'https://' + store + '/admin/oauth/access_token',
        method: 'POST',
        redirect: 'error',
        body: { client_id: client, client_secret: secret, code },
      })
  })
  async function call(query: string, cookie = '', body?: unknown) {
    const req = {
      method: body === undefined ? 'GET' : 'POST',
      url: '/api/merchant' + query,
      body,
      headers: {
        host: new URL(origin).host,
        origin,
        cookie,
        'x-onda-store': '1',
        'content-type': 'application/json',
      },
    } as unknown as IncomingMessage
    const cookies: string[] = []
    let location = '',
      raw = ''
    const res = {
      statusCode: 0,
      setHeader: () => {},
      appendHeader: (key: string, value: string) => {
        if (key === 'Set-Cookie') cookies.push(value)
      },
      writeHead: (status: number, headers: { Location: string }) => {
        res.statusCode = status
        location = headers.Location
        return res
      },
      end: (text = '') => {
        raw = text
      },
    } as unknown as ServerResponse
    await handler(req, res)
    assert.doesNotMatch(
      [location, ...cookies, raw].join(' '),
      /mock-merchant-token|mock-merchant-secret|test-grant-code/,
    )
    return { status: res.statusCode, location, cookies, data: raw ? JSON.parse(raw) : undefined }
  }
  async function login() {
    const auth = await call('?login=' + idea + '&price=31.50')
    assert.equal(auth.status, 303)
    const target = new URL(auth.location)
    assert.equal(target.origin + target.pathname, 'https://' + store + '/admin/oauth/authorize')
    assert.equal(target.searchParams.get('client_id'), client)
    assert.equal(target.searchParams.get('scope'), scopes)
    assert.equal(target.searchParams.get('redirect_uri'), origin + '/api/merchant')
    assert.equal(target.searchParams.get('grant_options[]'), 'per-user')
    const state = target.searchParams.get('state')
    assert.ok(state)
    assert.ok(auth.cookies[0].startsWith(pending))
    assert.match(auth.cookies[0], /; Secure; HttpOnly; SameSite=Lax; Max-Age=600$/)
    return { cookie: auth.cookies[0].split(';')[0], state }
  }
  return { call, login, remote }
}

test('OAuth verifies the HMAC of sorted parameters and a five-minute timestamp in either direction', (t) => {
  t.mock.method(Date, 'now', () => now)
  for (const delta of [-300, 0, 300])
    assert.equal(validCallback(callback('state', store, delta), secret), true)
  for (const delta of [-301, 301, NaN, Infinity])
    assert.equal(validCallback(callback('state', store, delta), secret), false)
  const params = callback('state')
  assert.equal(validCallback(params, 'another-secret'), false)
  params.set('code', 'changed')
  assert.equal(validCallback(params, secret), false)
  const duplicate = callback('state')
  duplicate.append('code', code)
  duplicate.set(
    'hmac',
    sign('code=' + code + '&code=' + code + '&shop=' + store + '&state=state&timestamp=' + now / 1000),
  )
  assert.equal(validCallback(duplicate, secret), false)
  for (const hmac of ['', 'x'.repeat(64), 'a'.repeat(63)]) {
    const invalid = callback('state')
    invalid.set('hmac', hmac)
    assert.equal(validCallback(invalid, secret), false)
  }
})

test('invalid cookies, state, shop, signature or timestamp fail before exchanging a code', async (t) => {
  const { call, login, remote } = fixture(t)
  const { state, cookie } = await login()
  const wrong = callback(state)
  wrong.set('hmac', '0'.repeat(64))
  const denied = async (query: string, session: string) => {
    const result = await call(query, session)
    assert.equal(result.status, 303)
    assert.ok(result.location.endsWith('&access=failed'))
    assert.equal(result.cookies.length, 1)
    assert.ok(result.cookies[0].startsWith(pending + ';'))
  }
  await denied('?' + callback(state), '')
  await denied('?' + callback(state), pending + 'invalid')
  await denied('?' + callback('another'), cookie)
  await denied('?' + callback(state, 'another.myshopify.com'), cookie)
  await denied('?' + callback(state, store, -301), cookie)
  await denied('?' + wrong, cookie)
  await denied('?error=access_denied', cookie)
  assert.deepEqual(remote.calls, [])
})

test('only the account owner with all permissions gets a bounded session for the pinned shop', async (t) => {
  const { call, login, remote } = fixture(t)
  const sessions = new Set<string>()
  for (const [seconds, limit] of [
    [36000, 28800],
    [120, 120],
  ]) {
    remote.grant.expires_in = seconds
    const { state, cookie } = await login()
    const result = await call('?' + callback(state), cookie)
    assert.equal(result.status, 303)
    assert.equal(result.location, back)
    assert.ok(result.cookies[0].startsWith(pending + ';'))
    assert.ok(result.cookies[0].endsWith('Max-Age=0'))
    const session = result.cookies[1]
    assert.ok(session.startsWith(owner))
    assert.ok(session.endsWith('; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + limit))
    const req = { headers: { cookie: session.split(';')[0] } } as IncomingMessage
    const ticket = read<{ session: string }>(req, 'onda-store')
    assert.ok(ticket)
    assert.match(ticket.session, /^[\w-]{43}$/)
    assert.deepEqual(ticket, { id, store, session: ticket.session })
    sessions.add(ticket.session)
    const logout = await call('', session.split(';')[0], { action: 'logout' })
    assert.deepEqual(logout.data, { connected: false })
    assert.ok(logout.cookies[0].startsWith(owner + ';'))
    assert.ok(logout.cookies[0].endsWith('Max-Age=0'))
  }
  assert.equal(sessions.size, 2)
  assert.equal(remote.calls.length, 2)
})

test('a staff login, missing grant, insufficient scope or OAuth failure never sets an owner cookie', async (t) => {
  const { call, login, remote } = fixture(t)
  const grant = remote.grant
  for (const change of [
    { associated_user: { account_owner: false } },
    { associated_user: { account_owner: 'true' } },
    { associated_user: undefined },
    { scope: 'write_products,write_inventory,read_locations' },
    { expires_in: 0 },
    { access_token: '' },
    { status: 401 },
  ]) {
    remote.grant = { ...grant, ...change }
    remote.status = 'status' in change ? change.status! : 200
    const { state, cookie } = await login()
    const result = await call('?' + callback(state), cookie)
    assert.equal(result.location, back + '&access=failed')
    assert.equal(
      result.cookies.some((c) => c.startsWith(owner)),
      false,
    )
  }
  assert.equal(remote.calls.length, 7)
})

test('missing, invalid, expired and wrong-shop sessions cannot read live products, review or create drafts', async (t) => {
  const { call, remote } = fixture(t)
  for (const session of [
    '',
    owner + 'invalid',
    owner + seal('onda-store', { store, id }, -1),
    owner + seal('onda-store', { store, id: 'different-shop' }, 60),
    owner + seal('onda-store', { store: 'other.myshopify.com', id }, 60),
    owner + seal('onda-store-login', { store, id }, 60),
  ]) {
    for (const action of ['status', 'live', 'review', 'create']) {
      const result = await call('', session, { action, ideaId: idea, confirm: true })
      assert.equal(result.status, action === 'live' || action === 'status' ? 200 : 401)
      assert.deepEqual(result.data, { login: true, configured: false })
    }
  }
  assert.deepEqual(remote.calls, [])
})
