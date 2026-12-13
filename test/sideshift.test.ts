import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { sideShift } from '../server/sideshift.ts'

function withApiKey(t: TestContext, value = 'sspk_test_placeholder') {
  const previous = process.env.SIDESHIFT_API_KEY
  process.env.SIDESHIFT_API_KEY = value
  t.after(() => {
    if (previous === undefined) delete process.env.SIDESHIFT_API_KEY
    else process.env.SIDESHIFT_API_KEY = previous
  })
}

test('SideShift sin clave no consulta la red', async (t) => {
  withApiKey(t, '  ')
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: [] }))
  assert.deepEqual(await sideShift(), { configured: false, campaigns: [] })
  assert.equal(fetchMock.mock.callCount(), 0)
})

test('SideShift solo lee y expone un resumen de cada campaña', async (t) => {
  withApiKey(t)
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      data: [
        { id: 'c1', name: 'BA', status: 'draft', paymentStructure: { fixedAmount: 180 } },
        { id: 'c2', name: 'Miami' },
      ],
      nextCursor: 'cursor',
      hasMore: true,
    }),
  )
  assert.deepEqual(await sideShift(), {
    configured: true,
    campaigns: [
      { id: 'c1', name: 'BA', status: 'draft' },
      { id: 'c2', name: 'Miami', status: 'Sin informar' },
    ],
  })
  assert.equal(fetchMock.mock.callCount(), 1)
  const [url, options] = fetchMock.mock.calls[0]!.arguments
  assert.equal(url, 'https://app.sideshift.app/api/oauth/v1/campaigns?limit=25')
  assert.equal(options?.method, 'GET')
  assert.equal(options?.redirect, 'error')
  assert.deepEqual(options?.headers, { 'x-api-key': 'sspk_test_placeholder' })
})

test('SideShift distingue una cuenta vacía de un error de acceso', async (t) => {
  withApiKey(t)
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: [] }))
  assert.deepEqual(await sideShift(), { configured: true, campaigns: [] })
  fetchMock.mock.mockImplementation(async () => new Response('private', { status: 403 }))
  await assert.rejects(sideShift(), { message: 'SideShift respondió con HTTP 403.' })
})

test('SideShift descarta respuestas inválidas y oculta los detalles de red', async (t) => {
  withApiKey(t)
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response('private'))
  await assert.rejects(sideShift(), /respuesta inválida/)
  fetchMock.mock.mockImplementation(async () => Response.json({ data: [null] }))
  await assert.rejects(sideShift(), /identificador válido/)
  fetchMock.mock.mockImplementation(async () => {
    throw new Error('private')
  })
  await assert.rejects(sideShift(), { message: 'No se pudo conectar con SideShift.' })
})
