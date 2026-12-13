import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, request, type ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { shiftRoutes } from '../server/shift-routes.ts'

const company = 'Kora Creators'
const input = {
  name: 'Launch demo',
  startsAt: '2027-02-12',
  endsAt: '2027-02-19',
  platforms: ['tiktok', 'instagram'],
  minPosts: 2,
  brief: 'Show a product demo.\nCompare two hooks.',
}
const expected = {
  description: input.brief,
  name: input.name,
  startsAt: input.startsAt,
  endsAt: input.endsAt,
  status: 'draft',
  requirements: { platforms: input.platforms, minPosts: 2, contentGuidelines: input.brief },
  paymentStructure: { type: 'fixed', analyticsOnly: true },
}
const grant = {
  access: 'mock-access-token',
  refresh: 'mock-refresh-token',
  client: 'mock-client',
  scope: 'settings:read campaigns:read campaigns:write video-submissions:read',
  companyId: 'mock-company',
}
const id = 'prog_fake'
const send = (res: ServerResponse, value: unknown, status = 200) => {
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value))
}

// The route handler gets isolated storage and an ephemeral HTTP listener. All
// outbound requests go to a strict in-memory stub. No environment keys are used.
async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'onda-shift-routes-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  t.mock.property(process, 'env', {})
  const remote = {
    company: { id: grant.companyId, name: company },
    details: { id, ...expected } as Record<string, unknown>,
    detailStatus: 200,
    submissionsStatus: 200,
    filterMatches: [] as string[],
    writes: [] as unknown[],
    calls: [] as string[],
    unexpected: [] as string[],
    beforeCreate: async () => {},
  }
  async function authorize(companyId = grant.companyId, scope = grant.scope) {
    await writeFile(
      join(dir, 'grant.json'),
      JSON.stringify({ ...grant, companyId, scope, expires: Date.now() + 3600000 }),
    )
    await writeFile(join(dir, 'company.json'), JSON.stringify(companyId))
  }
  await authorize()
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
    const endpoint = String(url).replace(/^https:\/\/app\.sideshift\.app\/api\/oauth\/v1\//, '')
    const op = (init?.method ?? 'GET') + ' ' + endpoint
    remote.calls.push(op)
    const headers = new Headers(init?.headers)
    if (
      init?.redirect !== 'error' ||
      headers.get('authorization') !== 'Bearer ' + grant.access ||
      headers.has('x-api-key')
    ) {
      remote.unexpected.push('Credenciales o redirecciones inesperadas')
      throw Error('invalid test request')
    }
    switch (op) {
      case 'GET company':
        return Response.json({ data: remote.company })
      case 'POST campaigns':
        remote.writes.push(JSON.parse(String(init?.body)))
        await remote.beforeCreate()
        return Response.json({ data: { id } }, { status: 201 })
      case 'GET campaigns/' + id:
        return Response.json({ data: remote.details }, { status: remote.detailStatus })
      case 'GET campaigns?limit=25&status=draft':
      case 'GET campaigns?limit=25&status=active':
        return Response.json({ data: remote.filterMatches.includes(op.split('=').pop()!) ? [{ id }] : [] })
      case 'GET campaigns?limit=25':
        return Response.json({ data: [{ id, name: 'private-campaign' }, { id: 'private-id' }] })
      case 'GET video-submissions?limit=25':
        return Response.json(
          {
            data: {
              success: true,
              submissions: [
                { id: 'private-id', creatorName: 'private-creator', programName: 'private-campaign' },
              ],
            },
            message: 'private-error',
          },
          { status: remote.submissionsStatus },
        )
      default:
        remote.unexpected.push(op)
        throw Error('unexpected test request')
    }
  })
  t.after(() => {
    assert.deepEqual(remote.unexpected, [])
  })
  const handler = shiftRoutes(send, dir)
  const server = createServer((req, res) => {
    void handler(req, res, new URL(req.url!, 'http://' + req.headers.host)).catch(() => send(res, {}, 500))
  })
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())))
  const addr = server.address()
  assert.ok(addr && typeof addr === 'object')
  const origin = 'http://127.0.0.1:' + addr.port
  async function call(path: string, body?: unknown, headers: Record<string, string> = {}) {
    return new Promise<{ status: number; data: Record<string, unknown> }>((resolve, reject) => {
      const req = request(
        origin + '/api/shift/' + path,
        {
          method: body === undefined ? 'GET' : 'POST',
          agent: false,
          headers: { origin, 'x-onda-shift': '1', 'content-type': 'application/json', ...headers },
        },
        (res) => {
          let raw = ''
          res.setEncoding('utf8').on('data', (part) => {
            raw += part
          })
          res.on('end', () => {
            try {
              assert.equal(res.headers['cache-control'], 'no-store')
              assert.doesNotMatch(raw, /mock-access-token|mock-refresh-token|private-/)
              resolve({ status: res.statusCode!, data: JSON.parse(raw) })
            } catch (error) {
              reject(error)
            }
          })
        },
      )
      req.on('error', reject)
      req.setTimeout(4000, () => req.destroy(Error('Tiempo agotado en servidor de pruebas')))
      req.end(body === undefined ? undefined : JSON.stringify(body))
    })
  }
  async function preview() {
    const { status, data } = await call('preview', input)
    assert.equal(status, 200)
    assert.equal(data.company, company)
    assert.deepEqual(data.payload, expected)
    assert.equal(typeof data.ticket, 'string')
    return data.ticket as string
  }
  const save = (ticket: string) => call('draft', { ticket, confirm: 'draft' })
  return { dir, remote, authorize, call, preview, save }
}

test('La vista previa rechaza otros orígenes, encabezados incompletos y acciones no permitidas', async (t) => {
  const { call, remote } = await fixture(t)
  assert.equal((await call('preview', input, { origin: 'https://example.org' })).status, 403)
  assert.equal((await call('preview', input, { 'x-onda-shift': '0' })).status, 403)
  assert.equal((await call('preview', input, { 'content-type': 'text/plain' })).status, 403)
  assert.equal((await call('preview', { ...input, status: 'active' })).status, 400)
  assert.equal((await call('preview', { ...input, marketplaceJob: {} })).status, 400)
  assert.equal((await call('draft', { confirm: 'draft' })).status, 409)
  assert.equal((await call('draft', { ticket: 'unknown', confirm: 'draft' })).status, 409)
  assert.deepEqual(remote.calls, [])
})

test('Solo se guarda el contenido revisado, una sola vez por ticket y por empresa', async (t) => {
  const { call, preview, save, remote, dir } = await fixture(t)
  const first = await preview()
  assert.deepEqual(remote.calls, ['GET company'])
  assert.equal((await call('draft', { ticket: first, confirm: 'active' })).status, 409)
  assert.equal((await call('draft', { ticket: first, confirm: 'draft', status: 'active' })).status, 409)
  assert.equal((await call('draft', { ticket: first, confirm: 'draft', brief: 'replacement' })).status, 409)
  assert.equal(remote.writes.length, 0)
  const receipt = {
    id,
    name: input.name,
    company,
    verified: true,
    briefVerified: true,
    status: 'draft',
    reused: false,
  }
  assert.deepEqual(await save(first), { status: 200, data: receipt })
  assert.equal((await save(first)).status, 409)
  const second = await preview()
  assert.notEqual(first, second)
  assert.deepEqual(await save(second), { status: 200, data: { ...receipt, reused: true } })
  assert.deepEqual(remote.writes, [expected])
  assert.equal(remote.calls.filter((op) => op === 'GET campaigns/' + id).length, 2)
  const receipts = (await readdir(dir)).filter((file) => file.startsWith('receipt-'))
  assert.equal(receipts.length, 1)
  assert.deepEqual(JSON.parse(await readFile(join(dir, receipts[0]), 'utf8')), { id })
})

test('Una vista previa caducada no permite guardar el contenido', async (t) => {
  const { preview, save, remote } = await fixture(t)
  const ticket = await preview()
  const future = Date.now() + 601000
  t.mock.method(Date, 'now', () => future)
  assert.equal((await save(ticket)).status, 409)
  assert.deepEqual(remote.writes, [])
})

test('Se revisan permisos y empresa antes de la vista previa y al cambiar de cuenta', async (t) => {
  const { call, authorize, remote, preview, save } = await fixture(t)
  for (const scope of ['settings:read campaigns:read', 'settings:read campaigns:write']) {
    await authorize(grant.companyId, scope)
    assert.equal((await call('preview', input)).status, 403)
  }
  await authorize()
  remote.company.name = 'Otra empresa'
  assert.equal((await call('preview', input)).status, 403)
  remote.company.name = company
  const ticket = await preview()
  remote.company.id = 'company-changed'
  assert.equal((await call('preview', input)).status, 403)
  await authorize(remote.company.id)
  assert.equal((await save(ticket)).status, 403)
  assert.deepEqual(remote.writes, [])
})

test('La respuesta de creación no acredita que la campaña sea un borrador ni que el brief se guardó', async (t) => {
  const { preview, save, remote } = await fixture(t)
  remote.details = { id }
  const initial = await save(await preview())
  assert.equal(initial.data.verified, false)
  assert.equal(initial.data.briefVerified, false)
  assert.equal(initial.data.status, 'Sin informar')
  remote.details = { id, status: 'active' }
  const active = await save(await preview())
  assert.equal(active.data.verified, false)
  assert.equal(active.data.status, 'active')
  remote.details = { id, status: 'draft', requirements: { contentGuidelines: 'Other brief' } }
  const changed = await save(await preview())
  assert.equal(changed.data.verified, true)
  assert.equal(changed.data.briefVerified, false)
  remote.detailStatus = 403
  const denied = await save(await preview())
  assert.equal(denied.data.verified, false)
  assert.equal(denied.data.briefVerified, false)
  assert.equal(remote.writes.length, 1)
})

test('El resumen solo comunica cantidades y conserva resultados parciales sin datos personales', async (t) => {
  const { call, remote } = await fixture(t)
  assert.deepEqual(await call('summary'), {
    status: 200,
    data: { campaigns: { count: 2 }, submissions: { count: 1 } },
  })
  remote.submissionsStatus = 403
  const partial = await call('summary')
  assert.equal(partial.status, 200)
  assert.deepEqual(partial.data.campaigns, { count: 2 })
  assert.match(JSON.stringify(partial.data.submissions), /video-submissions:read/)
  assert.deepEqual(remote.writes, [])
})

test('Dos confirmaciones simultáneas de la misma propuesta no duplican el POST', async (t) => {
  const { preview, save, remote } = await fixture(t)
  const first = await preview(),
    second = await preview()
  let notify!: () => void, release!: () => void
  const entered = new Promise<void>((resolve) => {
    notify = resolve
  })
  const ready = new Promise<void>((resolve) => {
    release = resolve
  })
  remote.beforeCreate = async () => {
    notify()
    await ready
  }
  const pending = save(first)
  try {
    await Promise.race([entered, pending.then(() => assert.fail('Faltó la escritura de prueba'))])
    assert.equal((await save(second)).status, 409)
  } finally {
    release()
  }
  assert.equal((await pending).status, 200)
  assert.deepEqual(remote.writes, [expected])
})

test('Si se pierde el permiso de lectura luego de revisar no se escribe un borrador sin posibilidad de verificarlo', async (t) => {
  const { preview, save, authorize, remote } = await fixture(t)
  const ticket = await preview()
  await authorize(grant.companyId, 'settings:read campaigns:write')
  assert.equal((await save(ticket)).status, 403)
  assert.deepEqual(remote.writes, [])
})

test('El estado ausente se verifica por ID en filtros opuestos, sin repetir escrituras', async (t) => {
  const { preview, save, remote, call } = await fixture(t)
  assert.deepEqual((await call('check', input)).data, {})
  remote.details = { id, description: expected.description, requirements: expected.requirements }
  remote.filterMatches = ['draft']
  const r = await save(await preview())
  assert.equal(r.data.verified, true)
  assert.equal(r.data.briefVerified, true)
  assert.equal((await call('check', input)).data.verified, true)
  remote.filterMatches = ['draft', 'active']
  assert.equal((await call('check', input)).data.verified, false)
  remote.filterMatches = ['active']
  assert.equal((await call('check', input)).data.status, 'active')
  assert.equal(remote.writes.length, 1)
})
