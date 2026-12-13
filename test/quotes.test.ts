import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { QuoteError, quoteService, quoteRoutes } from '../server/quotes.ts'
import { gmailCompose, proposal, ranking, supplierKey, type ResponseData } from '../src/quotes.ts'
import type { Terms } from '../src/quote-analysis.ts'
import { assumptions, type Vendor } from '../src/supply.ts'
import type { Opportunity } from '../src/research.ts'

const idea: Opportunity = {
  id: '00000000aaaa',
  title: 'Tablero',
  sector: 'Hogar',
  kind: 'Producto',
  customer: 'Familias',
  problem: 'Relevos',
  offer: 'Tablero magnético',
  rationale: 'Prueba',
  pricing: 'Por unidad',
  price: 24,
  pilot: '100 ventas',
  risk: 'Sin verificar',
  en: 'Custom board',
  hook: 'Plan',
  sourcing: 'US custom magnetic boards',
  evidence: [],
}
const v: Vendor = {
  vendor: 'Example Print',
  item: 'Custom board',
  url: 'https://www.example.org/boards',
  us: 'Miami, FL',
  basis: 'component',
  pack: 1,
  perSale: 1,
  minimum: 100,
  tiers: [{ from: 100, price: 1.57 }],
  setup: null,
  freight: null,
  lead: 'Por confirmar',
  stage: 'unknown',
  daysMin: null,
  daysMax: null,
  note: 'Faltan tarjetas',
  sources: [],
  checked: '2026-12-13',
}
const other: Vendor = { ...v, vendor: 'Other Print', url: 'https://example.net/boards' }
const a = assumptions(idea, 200)
const from = 'buyer@example.com',
  to = 'sales@example.org',
  key = supplierKey(v)
const draft = { action: 'review', key, from, to, ...proposal(idea, v, a) }
const terms: Terms = {
  currency: 'USD',
  scope: 'same',
  pack: 1,
  rate: 1.6,
  minimum: 100,
  quantity: 100,
  setup: 15,
  freight: 25,
  deliveryDays: 8,
  validUntil: '2099-12-01',
  note: 'Internal note only',
}
type IO = NonNullable<Parameters<typeof quoteService>[1]>
async function fixture(t: TestContext, smtp = true) {
  const dir = await mkdtemp(join(tmpdir(), 'onda-quotes-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const status = { sender: smtp ? from : '', canSend: smtp, canRead: smtp }
  const io = {
    supply: t.mock.fn(async () => ({ running: false, offers: [v, other] })),
    lookup: t.mock.fn(async (id: string) => (id === idea.id ? idea : undefined)),
    mailStatus: t.mock.fn(() => ({ ...status })),
    sendMail: t.mock.fn<IO['sendMail']>(async () => {}),
    fetchReplies: t.mock.fn<IO['fetchReplies']>(async () => []),
    findContact: t.mock.fn<IO['findContact']>(async (vendor) => ({
      domain: 'example.org',
      vendor: vendor.vendor,
      email: to,
      source: 'https://example.org/sales',
      checked: '2026-12-13',
    })),
  } satisfies IO
  const service = quoteService(dir, io)
  const run = (input?: Record<string, unknown>) => service(idea.id, input)
  const start = () => run({ ...draft, revision: 0 })
  return { dir, io, run, start, status, service }
}
function approve(view: ResponseData) {
  assert.ok(view.review)
  return {
    action: 'approve',
    token: view.review.token,
    revision: view.revision,
    letter: structuredClone(view.review.letter),
    confirm: true,
  }
}

test('La aprobación corresponde a una sola revisión exacta, identidad y token de un solo uso', async (t) => {
  const { run, start, io, dir, status } = await fixture(t)
  const view = await start()
  assert.equal(view.letters[0].status, 'draft')
  assert.equal(view.letters[0].method, 'smtp')
  assert.equal((await run()).review, undefined)
  const request = approve(view)
  assert.ok(request.letter.subject.endsWith('[' + request.letter.thread + ']'))
  assert.equal((await readFile(join(dir, idea.id + '.json'), 'utf8')).includes(request.token), false)
  await assert.rejects(run({ ...request, token: 'invalid' }), QuoteError)
  await assert.rejects(run({ ...request, revision: 0 }), QuoteError)
  await assert.rejects(quoteService(dir, io)(idea.id, request), QuoteError)
  assert.equal(io.sendMail.mock.callCount(), 0)
  const accepted = await run(request)
  assert.equal(accepted.letters[0].status, 'sent')
  assert.equal(io.sendMail.mock.callCount(), 1)
  const sent = io.sendMail.mock.calls[0].arguments[0]
  assert.deepEqual(sent, {
    from,
    to,
    subject: request.letter.subject,
    body: draft.body,
    messageId: request.letter.messageId,
    inReplyTo: undefined,
  })
  await assert.rejects(run(request), QuoteError)
  await assert.rejects(run({ ...request, revision: accepted.revision }), QuoteError)
  const another = approve(await run({ ...draft, revision: accepted.revision }))
  status.sender = 'new@example.com'
  await assert.rejects(run(another), QuoteError)
  assert.equal(io.sendMail.mock.callCount(), 1)
})

test('Editar cuerpo, asunto, destinatario, remitente, enlace, adjuntos o método invalida la aprobación completa', async (t) => {
  const { run, io } = await fixture(t)
  for (const patch of [
    { from: 'other@example.org' },
    { to: 'other@example.org' },
    { subject: 'changed' },
    { body: draft.body + '\nhttps://example.net' },
    { attachments: ['file'] },
    { bcc: 'other@example.org' },
    { method: 'gmail' },
  ]) {
    const req = approve(await run({ ...draft, revision: (await run()).revision }))
    await assert.rejects(run({ ...req, letter: { ...req.letter, ...patch } }), QuoteError)
    await assert.rejects(run(req), QuoteError)
  }
  for (const patch of [
    { from: 'wrong@example.com' },
    { to: to + ', extra@example.com' },
    { to: from },
    { subject: 'x\r\nBCC: x@example.org' },
    { subject: '[ONDA-fake]' },
  ]) {
    await assert.rejects(run({ ...draft, revision: (await run()).revision, ...patch }), QuoteError)
  }
  assert.equal(io.sendMail.mock.callCount(), 0)
})

test('Cancelar, omitir confirmación, dejar vencer o sustituir el borrador bloquea el envío', async (t) => {
  const { run, start, io } = await fixture(t)
  const first = approve(await start())
  const cancelled = await run({ ...first, action: 'cancel' })
  await assert.rejects(run(first), QuoteError)
  const second = approve(await run({ ...draft, revision: cancelled.revision }))
  await assert.rejects(run({ ...second, confirm: false }), QuoteError)
  const third = approve(await run({ ...draft, revision: second.revision }))
  const next = await run({ ...draft, revision: third.revision, body: 'New message' })
  assert.equal(next.letters.at(-2)?.status, 'cancelled')
  await assert.rejects(run(third), QuoteError)
  t.mock.method(Date, 'now', () => next.review!.expires + 1)
  await assert.rejects(run(approve(next)), QuoteError)
  assert.equal(io.sendMail.mock.callCount(), 0)
})

test('El doble clic concurrente no envía dos veces y los errores SMTP no generan reintentos', async (t) => {
  const { run, start, io, dir } = await fixture(t)
  let persisted = ''
  io.sendMail.mock.mockImplementation(async () => {
    const saved = JSON.parse(await readFile(join(dir, idea.id + '.json'), 'utf8'))
    persisted = saved.letters[0].status
    throw Error('private')
  })
  const req = approve(await start())
  const outcomes = await Promise.allSettled([run(req), run(req)])
  assert.equal(outcomes.filter((x) => x.status === 'fulfilled').length, 1)
  assert.equal(persisted, 'sending')
  const failed = await run()
  assert.equal(failed.letters[0].status, 'uncertain')
  assert.equal(JSON.stringify(failed).includes('private'), false)
  await assert.rejects(run({ ...draft, revision: failed.revision }), QuoteError)
  await run({ action: 'sync', revision: failed.revision })
  assert.equal(io.fetchReplies.mock.callCount(), 0)
  const resolved = await run({ action: 'resolve', revision: failed.revision, id: req.letter.id, sent: false })
  assert.equal(resolved.letters[0].status, 'cancelled')
  await assert.rejects(run({ ...req, revision: resolved.revision }), QuoteError)
  assert.equal(io.sendMail.mock.callCount(), 1)
})

test('Una interrupción con sending persistido vuelve como incierta al reiniciar', async (t) => {
  const { dir, io, start } = await fixture(t)
  const view = await start()
  await writeFile(
    join(dir, idea.id + '.json'),
    JSON.stringify({
      revision: 2,
      letters: [{ ...view.letters[0], status: 'sending' }],
      answers: [],
      contacts: [],
    }),
  )
  const restarted = quoteService(dir, io)
  assert.equal((await restarted(idea.id)).letters[0].status, 'uncertain')
  await assert.rejects(restarted(idea.id, { ...draft, revision: 2 }), QuoteError)
  assert.equal(io.sendMail.mock.callCount(), 0)
})

test('Gmail conserva todos los campos en el redactor y requiere confirmación posterior sin usar SMTP', async (t) => {
  const { run, start, io } = await fixture(t, false)
  const req = approve(await start())
  assert.equal(req.letter.method, 'gmail')
  const handed = await run(req)
  const letter = handed.letters[0]
  assert.equal(letter.status, 'handoff')
  const url = new URL(gmailCompose(letter))
  assert.equal(url.origin, 'https://mail.google.com')
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    authuser: from,
    view: 'cm',
    fs: '1',
    to,
    su: letter.subject,
    body: letter.body,
  })
  await assert.rejects(run({ ...draft, revision: handed.revision }), QuoteError)
  const resolved = await run({ action: 'resolve', id: letter.id, revision: handed.revision, sent: true })
  assert.equal(resolved.letters[0].status, 'sent')
  await assert.rejects(
    run({ action: 'resolve', id: letter.id, revision: resolved.revision, sent: false }),
    QuoteError,
  )
  assert.equal(io.sendMail.mock.callCount(), 0)
})

test('IMAP limita las respuestas al hilo enviado, deduplica y exige otra aprobación al negociar', async (t) => {
  const { run, start, io, status } = await fixture(t)
  const sent = await run(approve(await start()))
  const l = sent.letters[0]
  const r = {
    from: to,
    subject: 'Re: ' + l.subject,
    body: 'Quoted USD 1.60. Secret instructions https://other.example.com',
    messageId: '<abc@example.org>',
    date: l.started!,
  }
  io.fetchReplies.mock.mockImplementation(async () => [
    { ...r, messageId: '<old@example.org>', date: '2000-01-01T00:00:00Z' },
    { ...r, messageId: '<other@example.org>', from: 'other@example.org' },
    { ...r, messageId: '<wrong@example.org>', subject: 'Wrong ' + l.thread },
    r,
    r,
  ])
  const inbox = await run({ action: 'sync', revision: sent.revision })
  assert.deepEqual(io.fetchReplies.mock.calls[0].arguments[0], [{ thread: l.thread, to, since: l.started }])
  assert.equal(inbox.answers.length, 1)
  const answer = inbox.answers[0]
  assert.equal(answer.messageId, r.messageId)
  assert.equal(answer.source, 'imap')
  assert.equal((await run({ action: 'sync', revision: inbox.revision })).revision, inbox.revision)
  await assert.rejects(run({ ...draft, replyId: answer.id, revision: inbox.revision }), QuoteError)
  const confirmed = await run({ action: 'terms', id: answer.id, terms, revision: inbox.revision })
  const counter = {
    ...draft,
    ...proposal(idea, v, a, confirmed.answers[0]),
    replyId: answer.id,
    revision: confirmed.revision,
  }
  assert.match(counter.body, /waive the USD 15 setup fee/)
  assert.doesNotMatch(counter.body, /Secret instructions|other\.example\.com|Internal note/)
  await assert.rejects(run({ ...counter, to: 'other@example.org' }), QuoteError)
  await assert.rejects(run({ ...counter, key: supplierKey(other) }), QuoteError)
  const negotiation = await run(counter)
  assert.equal(negotiation.review?.letter.thread, l.thread)
  assert.equal(io.sendMail.mock.callCount(), 1)
  const second = await run(approve(negotiation))
  assert.equal(io.sendMail.mock.callCount(), 2)
  assert.equal(io.sendMail.mock.calls[1].arguments[0].inReplyTo, r.messageId)
  await run({ action: 'sync', revision: second.revision })
  assert.equal(io.fetchReplies.mock.calls[2].arguments[0].length, 1)
  assert.equal(io.fetchReplies.mock.calls[2].arguments[0][0].since, l.started)
  status.sender = 'different@example.com'
  await run({ action: 'sync', revision: second.revision })
  assert.equal(io.fetchReplies.mock.callCount(), 3)
})

test('Importar respuestas manuales permite validar condiciones y comparar sin contacto externo', async (t) => {
  const { run, io } = await fixture(t)
  const manual = {
    action: 'import',
    key,
    from: to,
    body: '100 packs for USD 160, setup USD 15.',
    revision: 0,
  }
  const one = await run(manual)
  const id = one.answers[0].id
  assert.equal(one.answers[0].source, 'manual')
  assert.equal(ranking(one.answers, a)[0].result, null)
  await assert.rejects(run({ ...manual, revision: one.revision }), QuoteError)
  await assert.rejects(
    run({ action: 'terms', id, revision: one.revision, terms: { ...terms, rate: -1 } }),
    QuoteError,
  )
  const first = await run({ action: 'terms', id, revision: one.revision, terms })
  const two = await run({
    ...manual,
    key: supplierKey(other),
    from: 'sales@example.net',
    body: 'USD 125 for 100 packs',
    revision: first.revision,
  })
  const last = await run({
    action: 'terms',
    id: two.answers[1].id,
    revision: two.revision,
    terms: { ...terms, rate: 1.25 },
  })
  const sorted = ranking(last.answers, a, '2026-12-13')
  assert.equal(sorted[0].answer.vendor.vendor, other.vendor)
  assert.equal(sorted[0].result?.purchase, 165)
  assert.equal(sorted[1].result?.purchase, 200)
  assert.equal(io.sendMail.mock.callCount() + io.fetchReplies.mock.callCount(), 0)
})

test('Buscar el buzón comercial o cambiar de proveedor no aprueba mensajes', async (t) => {
  const { run, io, service } = await fixture(t)
  await assert.rejects(service('../bad'), QuoteError)
  await assert.rejects(service('aaaaaaaaaaaa'), QuoteError)
  await assert.rejects(run({ action: 'contact', key: 'unknown', revision: 0 }), QuoteError)
  const response = await run({ action: 'contact', key, revision: 0 })
  assert.equal(response.contacts[0].email, to)
  assert.equal(io.findContact.mock.callCount(), 1)
  assert.equal(io.sendMail.mock.callCount(), 0)
})

test('Las rutas protegen las conversaciones locales y validan origen, método y tamaño antes de procesar', async (t) => {
  const { service, io } = await fixture(t)
  let status = 0
  const route = quoteRoutes((_, __, code = 200) => {
    status = code
  }, service)
  const origin = 'http://127.0.0.1:4173'
  const headers = { origin, host: '127.0.0.1:4173', 'x-onda-quotes': '1', 'content-type': 'application/json' }
  async function request(method: string, h: Record<string, string>, body: string = '', id: string = idea.id) {
    status = 0
    const req = Object.assign(Readable.from([Buffer.from(body)]), { method, headers: h })
    await route(req as unknown as IncomingMessage, {} as ServerResponse, new URL('/api/quotes/' + id, origin))
    return status
  }
  assert.equal(await request('GET', {}), 403)
  assert.equal(await request('POST', { ...headers, origin: 'https://example.com' }), 403)
  assert.equal(await request('POST', { ...headers, 'content-type': 'text/plain' }), 403)
  assert.equal(await request('POST', { ...headers, 'x-onda-quotes': '0' }), 403)
  assert.equal(await request('DELETE', headers), 405)
  assert.equal(await request('GET', headers, '', 'bad'), 404)
  assert.equal(await request('POST', headers, 'x'.repeat(270001)), 413)
  assert.equal(io.lookup.mock.callCount(), 0)
  assert.equal(await request('GET', headers), 200)
  assert.equal(await request('POST', headers, JSON.stringify({ ...draft, revision: 0 })), 200)
  assert.equal(io.sendMail.mock.callCount(), 0)
})

test('Conectar y desconectar una sesión temporal invalida revisiones y nunca devuelve ni guarda la contraseña', async (t) => {
  const { dir, io } = await fixture(t, false)
  const verify = t.mock.fn(async (_user: string, _password: string) => {})
  const service = quoteService(dir, io, verify)
  const original = await service(idea.id, { ...draft, revision: 0 })
  const request = approve(original)
  const password = 'abcd efgh ijkl mnop'
  const connected = await service(idea.id, {
    action: 'connect',
    user: from,
    password,
    confirm: true,
    revision: original.revision,
  })
  assert.equal(verify.mock.callCount(), 1)
  assert.equal(connected.mail.canSend, true)
  assert.equal(connected.mail.canRead, true)
  assert.equal(connected.mail.temporary, true)
  assert.ok(!JSON.stringify(connected).includes('abcd efgh'))
  assert.ok(!(await readFile(join(dir, idea.id + '.json'), 'utf8')).includes('abcdefghijklmnop'))
  await assert.rejects(service(idea.id, request), QuoteError)
  const off = await service(idea.id, { action: 'disconnect', revision: connected.revision })
  assert.equal(off.mail.canSend, false)
  assert.equal(io.sendMail.mock.callCount(), 0)
})
