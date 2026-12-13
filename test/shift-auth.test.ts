import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { createShiftSession } from '../server/shift-auth.ts'

const issuer = 'https://app.sideshift.app'
const api = issuer + '/api/oauth/v1/'
const origin = 'http://127.0.0.1:4173'
const redirect = origin + '/oauth/callback'
const scopes = ['campaigns:read', 'campaigns:write', 'video-submissions:read', 'settings:read']
const clientId = 'test-client'
const companyId = 'test-company'
const back = '123456abcdef'

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'onda-shift-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  t.mock.property(process, 'env', {})
  const now = { ms: 1780000000000 }
  t.mock.method(Date, 'now', () => now.ms)
  const remote = {
    company: { id: companyId, name: 'Kora Creators' },
    scope: scopes.join(' ') as string | undefined,
    tokenStatus: 200,
    revokeStatus: 200,
    registrations: [] as Record<string, unknown>[],
    exchanges: [] as URLSearchParams[],
    revocations: [] as URLSearchParams[],
    headers: [] as (string | null)[],
  }
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
    assert.equal(init?.redirect, 'error')
    assert.ok(init?.signal instanceof AbortSignal)
    assert.equal(init?.method ?? 'GET', String(url) === api + 'company' ? 'GET' : 'POST')
    switch (String(url)) {
      case api + 'register':
        remote.registrations.push(JSON.parse(String(init?.body)))
        return Response.json({ client_id: clientId, registration_access_token: 'test-registration' })
      case api + 'token': {
        remote.exchanges.push(new URLSearchParams(String(init?.body)))
        if (remote.tokenStatus !== 200)
          return Response.json(
            { error: 'invalid_grant', detail: 'private-token-details' },
            { status: remote.tokenStatus },
          )
        const index = remote.exchanges.length
        return Response.json({
          access_token: 'test-access-' + index,
          refresh_token: 'test-refresh-' + index,
          scope: remote.scope,
          expires_in: 3600,
          token_type: 'Bearer',
        })
      }
      case api + 'company':
        remote.headers.push(new Headers(init?.headers).get('authorization'))
        return Response.json({ data: remote.company })
      case api + 'revoke':
        remote.revocations.push(new URLSearchParams(String(init?.body)))
        return Response.json({}, { status: remote.revokeStatus })
      default:
        assert.fail('Ruta inesperada')
    }
  })
  const session = createShiftSession(dir)
  async function begin(returnTo = back) {
    const { url, cookie } = await session.begin(origin, returnTo)
    const login = new URL(url)
    const state = login.searchParams.get('state')
    assert.ok(state)
    const query = new URLSearchParams({ iss: issuer, state, code: 'test-code' })
    const finish = () => session.finish(origin, query, cookie)
    return { login, query, cookie, finish }
  }
  return { dir, now, session, remote, begin }
}

test('SideShift registra un cliente local, canjea el código con PKCE S256 y conserva solo el estado público', async (t) => {
  const { session, begin, dir, remote } = await fixture(t)
  assert.deepEqual(await session.status(), { connected: false })
  await assert.rejects(session.begin('https://example.org'), { status: 403 })
  await assert.rejects(session.begin('http://localhost:4173.example.org'), { status: 403 })
  const tx = await begin()
  assert.equal(remote.registrations.length, 1)
  const [registration] = remote.registrations
  assert.deepEqual(registration.redirect_uris, [redirect])
  assert.equal(registration.token_endpoint_auth_method, 'none')
  assert.deepEqual(String(registration.scope).split(' ').sort(), [...scopes].sort())
  assert.equal(tx.login.origin + tx.login.pathname, api + 'authorize')
  const params = tx.login.searchParams
  assert.equal(params.get('client_id'), clientId)
  assert.equal(params.get('response_type'), 'code')
  assert.equal(params.get('redirect_uri'), redirect)
  assert.equal(params.get('code_challenge_method'), 'S256')
  assert.equal(params.get('scope'), registration.scope)
  assert.ok(tx.cookie.length >= 32)
  assert.ok(!tx.login.href.includes(tx.cookie))
  assert.equal(await tx.finish(), back)
  const [exchange] = remote.exchanges
  assert.equal(exchange.get('code'), 'test-code')
  assert.equal(exchange.get('grant_type'), 'authorization_code')
  assert.equal(exchange.get('client_id'), clientId)
  assert.equal(exchange.get('redirect_uri'), redirect)
  const verifier = exchange.get('code_verifier')!
  assert.match(verifier, /^[A-Za-z0-9_-]{43,128}$/)
  assert.ok(!tx.login.href.includes(verifier))
  assert.equal(createHash('sha256').update(verifier).digest('base64url'), params.get('code_challenge'))
  assert.deepEqual(remote.headers, ['Bearer test-access-1'])
  assert.deepEqual(await session.status(), {
    connected: true,
    company: 'Kora Creators',
    method: 'oauth',
    writable: true,
  })
  const second = await begin('https://example.org')
  assert.equal(remote.registrations.length, 1)
  assert.notEqual(tx.cookie, second.cookie)
  assert.notEqual(tx.query.get('state'), second.query.get('state'))
  assert.notEqual(params.get('code_challenge'), second.login.searchParams.get('code_challenge'))
  assert.equal(await second.finish(), '')
  if (process.platform !== 'win32') {
    for (const file of await readdir(dir)) assert.equal((await stat(join(dir, file))).mode & 0o777, 0o600)
  }
})

test('La autorización está ligada a cookie, origen, state, emisor y plazo y se consume una sola vez', async (t) => {
  const { session, begin, remote, now } = await fixture(t)
  const tx = await begin()
  await assert.rejects(session.finish(origin, tx.query, 'stale-cookie'), { status: 403 })
  await assert.rejects(session.finish('http://localhost:4173', tx.query, tx.cookie), { status: 403 })
  for (const param of ['state', 'iss', 'code']) {
    const missing = await begin()
    missing.query.delete(param)
    await assert.rejects(missing.finish(), { status: 403 })
  }
  for (const param of ['state', 'iss']) {
    const invalid = await begin()
    invalid.query.set(param, 'https://example.org')
    await assert.rejects(invalid.finish(), { status: 403 })
  }
  now.ms += 601_000
  await assert.rejects(tx.finish(), { status: 403 })
  assert.equal(remote.exchanges.length, 0)
  const valid = await begin()
  await valid.finish()
  await assert.rejects(valid.finish(), { status: 403 })
  assert.equal(remote.exchanges.length, 1)
})

test('La primera conexión exige Kora Creators y el ID queda fijado incluso tras reiniciar y desconectar', async (t) => {
  const { session, begin, remote, dir } = await fixture(t)
  remote.company.name = 'Kora Creators (clon)'
  await assert.rejects((await begin()).finish(), { status: 403 })
  assert.deepEqual(await session.status(), { connected: false })
  remote.company.name = 'Kora Creators'
  await (await begin()).finish()
  remote.company.id = 'another-company'
  await assert.rejects(createShiftSession(dir).credentials(), { status: 403 })
  await assert.rejects((await begin()).finish(), { status: 403 })
  remote.company.id = companyId
  assert.equal((await session.credentials()).auth.token, 'test-access-2')
  await session.disconnect()
  remote.company.id = 'another-company'
  await assert.rejects((await begin()).finish(), { status: 403 })
  assert.deepEqual(await session.status(), { connected: false })
})

test('La lectura de perfil es obligatoria y nunca se presume permiso de escritura', async (t) => {
  const { begin, remote, session } = await fixture(t)
  remote.scope = 'campaigns:read campaigns:write'
  await assert.rejects((await begin()).finish(), { status: 403 })
  assert.equal(remote.headers.length, 0)
  remote.scope = 'settings:read campaigns:read'
  await (await begin()).finish()
  assert.deepEqual((await session.credentials()).scope, remote.scope.split(' '))
  assert.equal((await session.status()).writable, false)
})

test('Lecturas concurrentes rotan el par una vez y la próxima renovación utiliza el nuevo token y alcance', async (t) => {
  const { begin, remote, session, now, dir } = await fixture(t)
  await (await begin()).finish()
  now.ms += 3_601_000
  remote.scope = 'settings:read campaigns:read'
  const batch = await Promise.all(Array.from({ length: 8 }, () => session.credentials()))
  assert.ok(batch.every((x) => x.auth.token === 'test-access-2' && x.companyId === companyId))
  assert.equal(remote.exchanges.length, 2)
  assert.deepEqual(Object.fromEntries(remote.exchanges[1]), {
    grant_type: 'refresh_token',
    client_id: clientId,
    refresh_token: 'test-refresh-1',
  })
  assert.equal((await session.status()).writable, false)
  assert.ok((await readdir(dir)).every((f) => !f.endsWith('.tmp')))
  now.ms += 3_601_000
  remote.scope = undefined
  const next = await createShiftSession(dir).credentials()
  assert.equal(remote.exchanges[2].get('refresh_token'), 'test-refresh-2')
  assert.equal(next.auth.token, 'test-access-3')
  assert.deepEqual(next.scope, ['settings:read', 'campaigns:read'])
})

test('Una renovación de otra empresa no reemplaza el par local', async (t) => {
  const { begin, remote, session, now, dir } = await fixture(t)
  await (await begin()).finish()
  const file = join(dir, 'grant.json')
  const before = await readFile(file, 'utf8')
  remote.company.id = 'another-company'
  now.ms += 3_601_000
  await assert.rejects(session.credentials(), { status: 403 })
  assert.equal(await readFile(file, 'utf8'), before)
  remote.tokenStatus = 400
  await assert.rejects(session.credentials(), { status: 401, message: /^(?!.*private-token-details)/ })
})

test('La desconexión revoca el refresh token y limpia la sesión solamente al confirmarse', async (t) => {
  const { begin, remote, session, dir } = await fixture(t)
  await (await begin()).finish()
  remote.revokeStatus = 500
  await assert.rejects(session.disconnect(), { status: 502 })
  assert.equal((await session.credentials()).companyId, companyId)
  remote.revokeStatus = 200
  const pending = await begin()
  await session.disconnect()
  assert.deepEqual(Object.fromEntries(remote.revocations.at(-1)!), {
    client_id: clientId,
    token: 'test-refresh-1',
    token_type_hint: 'refresh_token',
  })
  await assert.rejects(pending.finish(), { status: 403 })
  assert.deepEqual(await createShiftSession(dir).status(), { connected: false })
  await assert.rejects(session.credentials(), { status: 401 })
})

test('Desconectar anula una autorización pendiente aunque aún no haya acceso guardado', async (t) => {
  const { begin, session, remote } = await fixture(t)
  const pending = await begin()
  await session.disconnect()
  await assert.rejects(pending.finish(), { status: 403 })
  assert.equal(remote.exchanges.length, 0)
  assert.equal(remote.revocations.length, 0)
})

test('Desconectar durante la renovación revoca el par nuevo sin reabrir la sesión', async (t) => {
  const { session, begin, remote, now, dir } = await fixture(t)
  await (await begin()).finish()
  now.ms += 3_601_000
  const [renewed] = await Promise.all([session.credentials(), session.disconnect()])
  assert.equal(renewed.auth.token, 'test-access-2')
  assert.deepEqual(
    remote.revocations.map((r) => r.get('token')),
    ['test-refresh-2'],
  )
  assert.deepEqual(await createShiftSession(dir).status(), { connected: false })
})
