import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  type Auth,
  SideShiftError,
  listCampaigns,
  listSubmissions,
  createDraft,
  draftPayload,
  inspectDraft,
} from '../server/sideshift.ts'

const auth: Auth = { scheme: 'oauth', token: 'example-opaque-test-credential' }
const api = 'https://app.sideshift.app/api/oauth/v1/'
const input = {
  name: 'Launch test',
  startsAt: '2027-01-12',
  endsAt: '2027-01-19',
  platforms: ['tiktok', 'instagram'],
  brief: 'A short demo.\nOne alternative.',
  minPosts: 2,
}
const expected = {
  description: input.brief,
  name: input.name,
  startsAt: input.startsAt,
  endsAt: input.endsAt,
  status: 'draft',
  requirements: { platforms: input.platforms, contentGuidelines: input.brief, minPosts: 2 },
  paymentStructure: { type: 'fixed', analyticsOnly: true },
}
const matchError = (status: number) => (error: unknown) =>
  error instanceof SideShiftError && error.status === status && !error.message.includes(auth.token)

test('Lectura de campañas OAuth sin exponer contratos ni metadatos de cuenta', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: [{ id: 'c7', name: 'Demo', status: 'draft', contractors: ['private'] }] }),
  )
  assert.deepEqual(await listCampaigns(auth), [{ id: 'c7', name: 'Demo', status: 'draft' }])
  const [url, options] = network.mock.calls[0].arguments
  assert.equal(url, api + 'campaigns?limit=25')
  assert.equal(options?.method, 'GET')
  assert.deepEqual(options?.headers, { Authorization: 'Bearer ' + auth.token })
  assert.equal(options?.body, undefined)
  assert.equal(options?.redirect, 'error')
})

test('Entregas usa data.submissions y conserva solo metadatos mínimos de revisión', async (t) => {
  const submission = {
    id: 's1',
    programId: 'p1',
    programName: 'Test',
    status: 'pending',
    displayStatus: 'library',
    submittedAt: '2026-12-05T10:15:50.000Z',
    creatorName: 'private',
    feedback: 'internal',
    videos: [{ url: 'private-url' }],
  }
  const network = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: { success: true, submissions: [submission] } }),
  )
  assert.deepEqual(await listSubmissions(auth), [
    {
      id: 's1',
      programId: 'p1',
      programName: 'Test',
      status: 'library',
      submittedAt: submission.submittedAt,
    },
  ])
  const [url, options] = network.mock.calls[0].arguments
  assert.equal(url, api + 'video-submissions?limit=25')
  assert.equal(options?.method, 'GET')
  network.mock.mockImplementation(async () => Response.json({ data: { submissions: [] } }))
  assert.deepEqual(await listSubmissions(auth), [])
  for (const data of [
    [],
    { success: false, submissions: [] },
    { submissions: [null] },
    { submissions: [{ id: 's1', programName: auth.token }] },
  ]) {
    network.mock.mockImplementation(async () => Response.json({ data }))
    await assert.rejects(listSubmissions(auth), matchError(502))
  }
})

test('Un borrador produce solo el JSON previsualizado y una clave de idempotencia estable por contenido', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: { id: 'prog_001' } }, { status: 201 }),
  )
  assert.deepEqual(draftPayload(input), expected)
  assert.deepEqual(await createDraft(auth, input), { id: 'prog_001', name: input.name, status: 'draft' })
  await createDraft({ scheme: 'key', token: 'example-test-key' }, input)
  await createDraft(auth, { ...input, brief: 'A different brief.' })
  assert.equal(network.mock.callCount(), 3)
  const keys = network.mock.calls.map(({ arguments: [url, opts] }, index) => {
    assert.equal(url, api + 'campaigns')
    assert.equal(opts?.method, 'POST')
    assert.equal(opts?.redirect, 'error')
    const headers = new Headers(opts?.headers)
    assert.equal(headers.get('authorization'), index === 1 ? null : 'Bearer ' + auth.token)
    assert.equal(headers.get('x-api-key'), index === 1 ? 'example-test-key' : null)
    assert.equal(headers.get('content-type'), 'application/json')
    assert.equal(headers.get('x-company-id'), null)
    if (index < 2) assert.deepEqual(JSON.parse(String(opts?.body)), expected)
    const key = headers.get('idempotency-key')
    assert.ok(key)
    return key
  })
  assert.equal(keys[0], keys[1])
  assert.notEqual(keys[1], keys[2])
})

test('Exige un brief visible y no confunde los requisitos con la pestaña Brief', async (t) => {
  assert.throws(
    () => draftPayload({ name: 'Test', startsAt: '2028-02-29', platforms: ['youtube'] }),
    matchError(400),
  )
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: { id: 'demo', status: 'draft', requirements: expected.requirements } }),
  )
  assert.equal((await inspectDraft(auth, 'demo')).brief, undefined)
})

test('No se pueden inyectar estados activos, pagos, mensajes, personas, trabajos ni campos inválidos', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: { id: 'not-reachable' } }),
  )
  const forbidden = [
    { status: 'active' },
    { paymentStructure: { fixedAmount: 10 } },
    { settings: { commentToDm: { enabled: true } } },
    { creators: ['x'] },
    { marketplaceJob: {} },
    { 'settings.commentToDm': true },
    { requirements: { platforms: ['tiktok'] } },
    { companyId: 'other' },
    { name: '' },
    { name: 'two\nlines' },
    { name: 'a'.repeat(181) },
    { name: 0 },
    { startsAt: '2026-02-29' },
    { startsAt: '2027-02-31' },
    { startsAt: undefined },
    { startsAt: '01/12/2027' },
    { endsAt: '2027-01-11' },
    { endsAt: 'invalid' },
    { platforms: 'tiktok' },
    { platforms: [] },
    { platforms: ['other'] },
    { platforms: ['tiktok', 'tiktok'] },
    { minPosts: 0 },
    { minPosts: 101 },
    { minPosts: 2.3 },
    { minPosts: '1' },
    { brief: '   ' },
    { brief: 'a'.repeat(8001) },
    { brief: [] },
  ]
  for (const value of [null, [], ...forbidden.map((patch) => ({ ...input, ...patch }))]) {
    await assert.rejects(createDraft(auth, value), matchError(400))
  }
  await assert.rejects(createDraft({ ...auth, token: '' }, input), matchError(401))
  assert.equal(network.mock.callCount(), 0)
})

test('Se consulta la campaña devuelta sin presumir estado ni exponer roster o pagos', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: { ...expected, id: 'prog_X-1', creators: ['private'] } }),
  )
  for (const id of ['', '..', 'x/y', 'x?companyId=other', '%2f', 'other#', ' https://example.com/']) {
    await assert.rejects(inspectDraft(auth, id), matchError(400))
  }
  assert.equal(network.mock.callCount(), 0)
  assert.deepEqual(await inspectDraft(auth, 'prog_X-1'), {
    id: 'prog_X-1',
    name: input.name,
    status: 'draft',
    brief: input.brief,
  })
  const [url, options] = network.mock.calls[0].arguments
  assert.equal(url, api + 'campaigns/prog_X-1')
  assert.equal(options?.method, 'GET')
  network.mock.mockImplementation(async () => Response.json({ data: { id: 'prog_X-1' } }))
  assert.equal((await inspectDraft(auth, 'prog_X-1')).status, 'Sin informar')
  network.mock.mockImplementation(async () => Response.json({ data: { id: 'prog_X-1', status: 'active' } }))
  assert.equal((await inspectDraft(auth, 'prog_X-1')).status, 'active')
  await assert.rejects(inspectDraft(auth, 'wrong'), matchError(502))
})

test('Errores HTTP incluyen el permiso requerido sin reflejar el cuerpo del proveedor', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', async () => new Response(auth.token, { status: 403 }))
  await assert.rejects(listCampaigns(auth), /campaigns:read/)
  await assert.rejects(listSubmissions(auth), /video-submissions:read/)
  await assert.rejects(createDraft(auth, input), /campaigns:write/)
  for (const code of [400, 401, 402, 403, 404, 409, 429, 500]) {
    network.mock.mockImplementation(async () => new Response(auth.token, { status: code }))
    await assert.rejects(createDraft(auth, input), matchError(code === 500 ? 502 : code))
  }
})

test('Respuestas ambiguas o con requisitos descartados no confirman ni reintentan la creación', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', async () => {
    throw Error(auth.token)
  })
  await assert.rejects(createDraft(auth, input), matchError(502))
  const rows = [
    {},
    null,
    { id: 'prog', strippedKeys: ['requirements'] },
    { id: 'prog', status: 'active' },
    { id: 'prog', marketplaceJob: {} },
    { id: 'prog', sideChat: {} },
    { id: auth.token },
  ]
  for (const data of rows) {
    network.mock.mockImplementation(async () => Response.json({ data }))
    await assert.rejects(createDraft(auth, input), matchError(502))
  }
  assert.equal(network.mock.callCount(), rows.length + 1)
})
