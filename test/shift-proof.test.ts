import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, stat, unlink } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { draftPayload } from '../server/sideshift.ts'
import { receiptPath } from '../server/shift-proof.ts'
import { privateSave } from '../server/shift-auth.ts'
import { shiftRoutes } from '../server/shift-routes.ts'
import { suggestions, campaign } from '../src/campaign.ts'
import type { ResearchRun } from '../src/research.ts'

const { ideas }: ResearchRun = JSON.parse(await readFile('data/ultimo-informe.json', 'utf8'))
const idea = ideas.find((i) => i.en === 'Family Handoff Board')!
const other = ideas.find((i) => i.id !== idea.id)!
const request = campaign(idea, suggestions(new Date('2026-12-13T12:30:00Z')))
const company = 'test-company'
const id = 'test-draft'
const draft = draftPayload(request)
const check = 'check?idea=' + idea.id
const proof = 'proof/' + idea.id
const origin = 'http://127.0.0.1:4173'

async function fixture(t: TestContext, authorized = true) {
  const dir = await mkdtemp(join(tmpdir(), 'onda-proof-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const grant = join(dir, 'grant.json')
  const pin = join(dir, 'company.json')
  const previous = receiptPath(dir, company, draft)
  if (authorized) {
    await privateSave(pin, company)
    await privateSave(grant, {
      companyId: company,
      scope: 'campaigns:read campaigns:write settings:read',
      access: 'test-access',
      refresh: 'test-refresh',
      expires: Date.now() + 3600000,
    })
  }
  const mock = {
    calls: [] as string[],
    company: 'Kora Creators',
    status: 'draft',
    brief: request.brief,
    offline: false,
  }
  t.mock.method(globalThis, 'fetch', async (url: string, options?: RequestInit) => {
    const verb = options?.method ?? 'GET'
    const path = new URL(url).pathname.split('/v1/')[1]
    mock.calls.push(verb + ' ' + path)
    if (mock.offline) throw Error()
    if (verb === 'GET' && path === 'company')
      return Response.json({ data: { id: company, name: mock.company } })
    if (verb === 'GET' && path === 'campaigns/' + id)
      return Response.json({
        data: {
          id,
          status: mock.status,
          description: mock.brief,
          requirements: { contentGuidelines: mock.brief },
        },
      })
    if (verb === 'POST' && path === 'campaigns') return Response.json({ data: { id, status: 'draft' } })
    throw Error('Unexpected route')
  })
  async function call(path: string, body?: unknown) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []) as IncomingMessage
    req.method = body ? 'POST' : 'GET'
    req.headers = {
      host: new URL(origin).host,
      origin,
      'content-type': 'application/json',
      'x-onda-shift': '1',
    }
    const res = { setHeader() {} } as unknown as ServerResponse
    output = undefined
    await router(req, res, new URL('/api/shift/' + path, origin))
    assert(output)
    return output as { status: number; data: Record<string, unknown> }
  }
  let output: { status: number; data: Record<string, unknown> } | undefined
  const router = shiftRoutes((_res, data, status = 200) => {
    output = { status, data: data as Record<string, unknown> }
  }, dir)
  return { dir, grant, pin, previous, mock, call }
}

test('Una instalación sin cuenta no crea archivos ni contacta a SideShift al abrir la demo', async (t) => {
  const { dir, mock, call } = await fixture(t, false)
  assert.deepEqual(await call(proof), { status: 200, data: {} })
  assert.equal((await call('proof/not-an-idea')).status, 404)
  assert.deepEqual(await readdir(dir), [])
  assert.deepEqual(mock.calls, [])
})

test('Un recibo sin inspección no alcanza. El guion y el borrador se verifican en Kora y se pueden comprobar sin red ni tokens', async (t) => {
  const { dir, grant, previous, mock, call } = await fixture(t)
  await privateSave(previous, { id })
  assert.deepEqual((await call(proof)).data, {})
  assert.equal((await call(check, request)).data.verified, true)
  assert.deepEqual(mock.calls, ['GET company', 'GET campaigns/' + id])
  await unlink(grant)
  mock.offline = true
  const saved = (await call(proof)).data
  assert.equal(saved.company, 'Kora Creators')
  assert.equal(saved.id, id)
  assert.deepEqual(saved.platforms, request.platforms)
  assert.ok(Number.isFinite(Date.parse(String(saved.checkedAt))))
  assert.equal(saved.briefHash, createHash('sha256').update(request.brief).digest('hex'))
  assert.notEqual(
    saved.briefHash,
    createHash('sha256')
      .update(campaign(idea, { ...suggestions(), angle: 'problem' }).brief)
      .digest('hex'),
  )
  assert.doesNotMatch(JSON.stringify(saved), /test-access|test-refresh|test-company|Opening line/)
  const file = join(
    dir,
    (await readdir(dir)).find((x) => x.startsWith('proof-'))!,
  )
  assert.equal((await stat(file)).mode & 0o777, 0o600)
  assert.doesNotMatch(await readFile(file, 'utf8'), /test-access|test-refresh|test-company|Opening line/)
  assert.deepEqual(mock.calls, ['GET company', 'GET campaigns/' + id])
})

test('Un recibo histórico no se puede reasignar a otra idea o cuenta. Tampoco se informa si desapareció el original', async (t) => {
  const { pin, previous, call } = await fixture(t)
  await privateSave(previous, { id })
  await call(check, request)
  await call('check?idea=' + other.id, request)
  assert.deepEqual((await call('proof/' + other.id)).data, {})
  await privateSave(pin, 'different')
  assert.deepEqual((await call(proof)).data, {})
  await privateSave(pin, company)
  assert.equal((await call(proof)).data.id, id)
  await unlink(previous)
  assert.deepEqual((await call(proof)).data, {})
})

test('Se descarta el comprobante ante un guion modificado o una campaña activa', async (t) => {
  const { mock, previous, call } = await fixture(t)
  await privateSave(previous, { id })
  await call(check, request)
  mock.brief = 'Changed'
  await call(check, request)
  assert.deepEqual((await call(proof)).data, {})
  mock.brief = request.brief
  await call(check, request)
  assert.equal((await call(proof)).data.id, id)
  mock.status = 'active'
  await call(check, request)
  assert.deepEqual((await call(proof)).data, {})
  assert.equal(
    mock.calls.every((x) => x.startsWith('GET ')),
    true,
  )
})

test('Se bloquea otra empresa antes de inspeccionar la campaña', async (t) => {
  const { previous, mock, call } = await fixture(t)
  await privateSave(previous, { id })
  mock.company = 'Some other company'
  assert.equal((await call(check, request)).status, 403)
  assert.deepEqual((await call(proof)).data, {})
  assert.deepEqual(mock.calls, ['GET company'])
})

test('La idea queda fijada en el ticket de revisión aunque se renombre la campaña', async (t) => {
  const { call, mock } = await fixture(t)
  const reviewed = await call('preview?idea=' + idea.id, { ...request, name: 'Custom name' })
  assert.deepEqual((await call(proof)).data, {})
  await call('draft?idea=' + other.id, { ticket: reviewed.data.ticket, confirm: 'draft' })
  assert.equal((await call(proof)).data.id, id)
  assert.deepEqual((await call('proof/' + other.id)).data, {})
  assert.deepEqual(mock.calls, ['GET company', 'GET company', 'POST campaigns', 'GET campaigns/' + id])
})
