import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { test, type TestContext } from 'node:test'
import handler from '../api/creator.ts'
import { origin, seal } from '../server/cloud-session.ts'

const company = { id: 'test-company', name: 'Kora Creators' }
const id = 'mock_draft'
const proposal = {
  name: 'Testing the new weekender',
  startsAt: '2027-01-12',
  endsAt: '2027-01-19',
  platforms: ['tiktok', 'instagram'],
  minPosts: 2,
  brief: 'Show the bag packed for a weekend.\nFilm the interior compartments.',
}
const expected = {
  name: proposal.name,
  status: 'draft',
  description: proposal.brief,
  startsAt: proposal.startsAt,
  endsAt: proposal.endsAt,
  requirements: { platforms: proposal.platforms, minPosts: 2, contentGuidelines: proposal.brief },
  paymentStructure: { type: 'fixed', analyticsOnly: true },
}
const pair = {
  company: company.id,
  session: 'test-creator-session',
  access: 'test-access-token',
  refresh: 'test-refresh-token',
}
function session(changes: Partial<typeof pair> = {}, seconds = 300) {
  return '__Host-onda-ss=' + seal('onda-ss', { ...pair, expires: Date.now() + 3600000, ...changes }, seconds)
}

// Invoke the serverless handler directly, with an in-memory fetch replacement and isolated environment.
function fixture(t: TestContext) {
  t.mock.property(process, 'env', {
    ONDA_SESSION_SECRET: 'b3'.repeat(32),
    SIDESHIFT_COMPANY_ID: company.id,
    SIDESHIFT_CLIENT_ID: 'test-client',
  })
  const remote = {
    company: { ...company },
    detail: { id, ...expected } as Record<string, unknown>,
    detailStatus: 200,
    matches: [] as string[],
    existing: false,
    calls: [] as string[],
    writes: [] as { payload: unknown; key: string | null }[],
    unexpected: [] as string[],
  }
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
    const route = String(url).replace(/^https:\/\/app\.sideshift\.app\/api\/oauth\/v1\//, '')
    const op = (init?.method ?? 'GET') + ' ' + route
    remote.calls.push(op)
    const headers = new Headers(init?.headers)
    if (
      headers.get('authorization') !== 'Bearer ' + pair.access ||
      headers.has('x-api-key') ||
      init?.redirect !== 'error'
    ) {
      remote.unexpected.push(op + ' headers')
      throw Error('Unexpected headers')
    }
    switch (op) {
      case 'GET company':
        return Response.json({ data: remote.company })
      case 'GET campaigns?limit=25':
        return Response.json({ data: remote.existing ? [{ id, name: proposal.name }] : [] })
      case 'GET campaigns?limit=25&status=draft':
      case 'GET campaigns?limit=25&status=active':
        return Response.json({ data: remote.matches.includes(op.split('=').pop()!) ? [{ id }] : [] })
      case 'POST campaigns':
        remote.writes.push({ payload: JSON.parse(String(init?.body)), key: headers.get('idempotency-key') })
        remote.existing = true
        return Response.json({ data: { id } }, { status: 201 })
      case 'GET campaigns/' + id:
        return Response.json({ data: remote.detail }, { status: remote.detailStatus })
      default:
        remote.unexpected.push(op)
        throw Error('Unexpected request')
    }
  })
  t.after(() => assert.deepEqual(remote.unexpected, []))
  async function call(action: string, input?: unknown, cookie = session()) {
    const req = {
      method: 'POST',
      url: '/api/creator',
      headers: {
        host: new URL(origin).host,
        origin,
        cookie,
        'x-onda-shift': '1',
        'content-type': 'application/json',
      },
      body: { action, input },
    } as unknown as IncomingMessage
    let raw = ''
    const res = {
      statusCode: 0,
      setHeader: () => {},
      appendHeader: () => {},
      end: (text: string) => {
        raw = text
      },
    } as unknown as ServerResponse
    await handler(req, res)
    assert.doesNotMatch(raw, /test-access-token|test-refresh-token|test-creator-session/)
    return { status: res.statusCode, data: JSON.parse(raw) }
  }
  async function preview() {
    const result = await call('preview', proposal)
    assert.equal(result.status, 200)
    assert.deepEqual(result.data.payload, expected)
    assert.equal(result.data.company, company.name)
    assert.ok(result.data.ticket)
    return { ticket: result.data.ticket, confirm: 'draft' }
  }
  return { remote, call, preview }
}

test('invalid or wrong-company sessions cannot preview, inspect or save campaigns', async (t) => {
  const { remote, call } = fixture(t)
  for (const cookie of ['', '__Host-onda-ss=invalid', session({}, -1), session({ company: 'wrong' })]) {
    assert.deepEqual((await call('status', undefined, cookie)).data, { connected: false })
    for (const action of ['check', 'preview', 'draft'])
      assert.equal((await call(action, proposal, cookie)).status, 401)
  }
  assert.deepEqual(remote.calls, [])
})

test('preview validates the exact private brief locally and never publishes or pays', async (t) => {
  const { remote, call, preview } = fixture(t)
  await preview()
  for (const extra of [
    { status: 'active' },
    { marketplaceJob: true },
    { sideChat: true },
    { paymentStructure: { type: 'cash' } },
    { brief: '  ' },
  ]) {
    assert.equal((await call('preview', { ...proposal, ...extra })).status, 400)
  }
  assert.deepEqual(remote.calls, [])
})

test('requires the same session, company and unexpired confirmation without alterations', async (t) => {
  const { remote, call, preview } = fixture(t)
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const confirmation = await preview()
  assert.equal((await call('draft', confirmation, session({ session: 'different-login' }))).status, 409)
  const otherCompany = seal('ugc-review', { input: proposal, company: 'wrong', session: pair.session }, 60)
  for (const invalid of [
    {},
    { ...confirmation, ticket: otherCompany },
    { ...confirmation, ticket: confirmation.ticket + '!' },
    { ...confirmation, confirm: true },
    { ...confirmation, confirm: 'publish' },
    { ...confirmation, brief: 'Switch the product' },
  ])
    assert.equal((await call('draft', invalid)).status, 409)
  now += 600000
  assert.equal((await call('draft', confirmation)).status, 409)
  assert.deepEqual(remote.calls, [])
})

test('rechecks both company name and pinned company ID before any write', async (t) => {
  const { remote, call, preview } = fixture(t)
  const confirmation = await preview()
  for (const wrong of [
    { ...company, name: 'Keet' },
    { ...company, name: 'Invo' },
    { ...company, id: 'another-account' },
  ]) {
    remote.company = wrong
    assert.equal((await call('draft', confirmation)).status, 403)
  }
  assert.deepEqual(remote.calls, ['GET company', 'GET company', 'GET company'])
  assert.deepEqual(remote.writes, [])
})

test('saves only the reviewed draft and verifies it by ID, then reuses it on another confirmation', async (t) => {
  const { remote, call, preview } = fixture(t)
  const confirmation = await preview()
  const result = await call('draft', confirmation)
  const receipt = {
    id,
    name: proposal.name,
    company: company.name,
    status: 'draft',
    verified: true,
    briefVerified: true,
    hasBrief: true,
    reused: false,
  }
  assert.equal(result.status, 200)
  assert.deepEqual(result.data, receipt)
  assert.deepEqual(remote.calls, [
    'GET company',
    'GET campaigns?limit=25',
    'POST campaigns',
    'GET campaigns/' + id,
  ])
  const digest = createHash('sha256').update(JSON.stringify(expected)).digest('hex')
  assert.deepEqual(remote.writes, [{ payload: expected, key: 'onda-' + digest }])
  assert.deepEqual((await call('draft', confirmation)).data, { ...receipt, reused: true })
  assert.deepEqual((await call('check', proposal)).data, { ...receipt, reused: true })
  assert.equal(remote.writes.length, 1)
})

test('an omitted description does not invalidate draft status or imply the brief was verified', async (t) => {
  const { remote, call, preview } = fixture(t)
  remote.detail = { id, name: proposal.name }
  remote.matches = ['draft']
  const result = await call('draft', await preview())
  assert.equal(result.status, 200)
  assert.deepEqual(result.data, {
    id,
    name: proposal.name,
    company: company.name,
    status: 'draft',
    verified: true,
    briefVerified: false,
    hasBrief: false,
    reused: false,
  })
  assert.ok(remote.calls.includes('GET campaigns?limit=25&status=active'))
  assert.ok(remote.calls.includes('GET campaigns?limit=25&status=draft'))
  remote.matches = ['active', 'draft']
  const ambiguous = await call('draft', await preview())
  assert.equal(ambiguous.data.reused, true)
  assert.equal(ambiguous.data.verified, false)
  assert.equal(ambiguous.data.briefVerified, false)
  assert.equal(remote.writes.length, 1)
})

test('a same-name campaign with another brief or an active status is never edited', async (t) => {
  const { remote, call, preview } = fixture(t)
  remote.existing = true
  remote.detail = { id, name: proposal.name, status: 'active', description: 'Other brief' }
  const result = await call('draft', await preview())
  assert.equal(result.status, 200)
  assert.equal(result.data.reused, true)
  assert.equal(result.data.verified, false)
  assert.equal(result.data.hasBrief, true)
  assert.equal(result.data.briefVerified, false)
  assert.deepEqual(remote.writes, [])
})

test('a failed reread after creation leaves the receipt unverified without retrying the write', async (t) => {
  const { remote, call, preview } = fixture(t)
  remote.detailStatus = 503
  const result = await call('draft', await preview())
  assert.equal(result.status, 200)
  assert.equal(result.data.id, id)
  assert.equal(result.data.verified, false)
  assert.equal(result.data.briefVerified, false)
  assert.equal(remote.writes.length, 1)
})
