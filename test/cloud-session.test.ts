import { strict as assert } from 'node:assert'
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, test } from 'node:test'
import { cookie, ideaId, init, nonce, origin, post, read, seal, unseal } from '../server/cloud-session.ts'

// All inputs and responses stay in memory. Never read a local env file or connect to a store.
const previous = process.env.ONDA_SESSION_SECRET
beforeEach(() => {
  process.env.ONDA_SESSION_SECRET = 'a1'.repeat(32)
})
afterEach(() => {
  if (previous === undefined) delete process.env.ONDA_SESSION_SECRET
  else process.env.ONDA_SESSION_SECRET = previous
})

const flag = 'x-onda-store'
const valid = { action: 'review', sku: 'sample-123' }
const headers: IncomingHttpHeaders = {
  host: new URL(origin).host,
  origin,
  [flag]: '1',
  'content-type': 'application/json',
}
function request(body: unknown, overrides: IncomingHttpHeaders = {}, method = 'POST', chunks: Buffer[] = []) {
  return Object.assign(Readable.from(chunks), {
    headers: { ...headers, ...overrides },
    method,
    body,
  }) as unknown as IncomingMessage
}
function response() {
  const values = new Map<string, string>()
  const cookies: string[] = []
  const res = {
    setHeader: (key: string, value: string) => values.set(key.toLowerCase(), value),
    appendHeader: (key: string, value: string) => {
      assert.equal(key.toLowerCase(), 'set-cookie')
      cookies.push(value)
    },
  } as unknown as ServerResponse
  return { res, values, cookies }
}

test('initialization requires a matching host and a configured key, and never caches private data', () => {
  for (const host of [new URL(origin).host, 'localhost', 'other.test', undefined]) {
    const { res, values } = response()
    assert.equal(init(request(null, { host }), res), host === new URL(origin).host)
    assert.match(values.get('cache-control')!, /private, no-store/)
    assert.equal(values.get('referrer-policy'), 'no-referrer')
    assert.equal(values.get('content-type'), 'application/json; charset=utf-8')
  }
  for (const invalid of ['', 'abc', 'a'.repeat(63), 'x'.repeat(64), 'a'.repeat(65)]) {
    process.env.ONDA_SESSION_SECRET = invalid
    assert.equal(init(request(null), response().res), false)
  }
  delete process.env.ONDA_SESSION_SECRET
  assert.equal(init(request(null), response().res), false)
})

test('authenticated tickets are scoped to their purpose and reject altered data or a different key', () => {
  const token = seal('review', valid, 60)
  assert.deepEqual(unseal('review', token), valid)
  assert.notEqual(seal('review', valid, 60), token)
  assert.equal(unseal('session', token), undefined)
  for (const index of [0, 12, -1]) {
    const bytes = Buffer.from(token, 'base64url')
    bytes[index < 0 ? bytes.length + index : index] ^= 1
    assert.equal(unseal('review', bytes.toString('base64url')), undefined)
  }
  for (const malformed of [
    null,
    true,
    0,
    {},
    '',
    'a'.repeat(39),
    'a'.repeat(40001),
    token + '=',
    token.slice(1),
  ]) {
    assert.equal(unseal('review', malformed), undefined)
  }
  process.env.ONDA_SESSION_SECRET = 'b2'.repeat(32)
  assert.equal(unseal('review', token), undefined)
})

test('ticket expiration is exact and does not depend on real time passing', (t) => {
  let now = Date.UTC(2026, 11, 13)
  t.mock.method(Date, 'now', () => now)
  const token = seal('session', valid, 5)
  now += 4999
  assert.deepEqual(unseal('session', token), valid)
  now++
  assert.equal(unseal('session', token), undefined)
  assert.equal(unseal('session', seal('session', valid, 0)), undefined)
})

test('secure host cookies are independent, readable by exact name and cleared explicitly', () => {
  const { res, cookies } = response()
  cookie(res, 'shop', valid, 600)
  cookie(res, 'other', { user: 'sample' }, 300)
  assert.equal(cookies.length, 2)
  const pairs = cookies.map((s) => s.split(';')[0])
  assert.match(cookies[0], /^__Host-shop=[\w-]+; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=600$/)
  assert.doesNotMatch(cookies[0], /domain=/i)
  const req = request(null, { cookie: '__Host-shopper=wrong; ' + pairs[1] + '; ' + pairs[0] })
  assert.deepEqual(read(req, 'shop'), valid)
  assert.deepEqual(read(req, 'other'), { user: 'sample' })
  assert.equal(read(req, 'missing'), undefined)
  assert.equal(read(request(null), 'shop'), undefined)
  assert.equal(
    read(request(null, { cookie: pairs[1].replace('__Host-other=', '__Host-shop=') }), 'shop'),
    undefined,
  )
  cookie(res, 'shop', null, 0)
  assert.match(cookies[2], /^__Host-shop=; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=0$/)
  assert.equal(read(request(null, { cookie: cookies[2].split(';')[0] }), 'shop'), undefined)
  assert.throws(() => cookie(res, 'shop', { data: 'z'.repeat(4000) }, 600), /Cookie demasiado larga/)
  assert.equal(cookies.length, 3)
})

test('POST requires the exact origin, JSON media type and expected action header', async () => {
  for (const override of [
    { origin: undefined },
    { origin: 'https://example.org' },
    { origin: origin + '.invalid' },
    { [flag]: undefined },
    { [flag]: '0' },
    { [flag]: ['1', '1'] },
    { 'content-type': 'text/plain' },
    { 'content-type': undefined },
  ])
    assert.equal(await post(request(valid, override), flag), undefined)
  for (const method of ['GET', 'HEAD', 'OPTIONS', 'PUT']) {
    assert.equal(await post(request(valid, {}, method), flag), undefined)
  }
  assert.equal(await post(request(valid), 'x-onda-other'), undefined)
  assert.deepEqual(await post(request(valid), flag), valid)
})

test('accepts parsed, serialized and streamed objects, rejecting malformed input and arrays', async () => {
  const text = JSON.stringify(valid)
  assert.deepEqual(await post(request(text), flag), valid)
  const stream = request(undefined, {}, 'POST', [Buffer.from(text.slice(0, 5)), Buffer.from(text.slice(5))])
  assert.deepEqual(await post(stream, flag), valid)
  for (const input of ['{', '', 'false', 'null', '123', '[]', [], null, 10, true, undefined]) {
    assert.equal(await post(request(input), flag), undefined)
  }
})

test('the 45,000 limit is inclusive and applies cumulatively across request chunks', async () => {
  const exact = { data: 'a'.repeat(45000 - JSON.stringify({ data: '' }).length) }
  const excess = { data: exact.data + 'a' }
  for (const item of [exact, excess]) {
    const raw = JSON.stringify(item)
    const expected = item === exact ? item : undefined
    assert.deepEqual(await post(request(item), flag), expected)
    assert.deepEqual(await post(request(raw), flag), expected)
    const chunks = [Buffer.from(raw.slice(0, 30000)), Buffer.from(raw.slice(30000))]
    assert.deepEqual(await post(request(undefined, {}, 'POST', chunks), flag), expected)
  }
})

test('idea IDs and nonces use the expected formats', () => {
  assert.equal(ideaId('012345abcdef'), '012345abcdef')
  for (const value of [
    true,
    123,
    null,
    '../catalog',
    '012345abcdef0',
    'ABCDEF012345',
    'abcdef01234',
    '12345678901g',
  ])
    assert.equal(ideaId(value), '')
  const first = nonce()
  assert.match(first, /^[\w-]{43}$/)
  assert.equal(Buffer.from(first, 'base64url').length, 32)
  assert.notEqual(nonce(), first)
})
