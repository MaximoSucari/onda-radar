import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { ImapFlow, type FetchMessageObject } from 'imapflow'
import nodemailer, { type SMTPTransportOptions } from 'nodemailer'
import { createMail } from '../server/mail.ts'

const from = 'buyer@example.com'
const to = 'sales@example.org'
const env = { ONDA_MAIL_USER: from, ONDA_MAIL_PASSWORD: 'placeholder' }
const thread = 'ONDA-80fe11aa'
const letter = {
  from,
  to,
  subject: 'Quote [' + thread + ']',
  body: 'Hi,\nPlease quote 100 boards.\n',
  messageId: '1493@example.com',
}
const since = '2025-01-01T00:00:00Z'
const date = '2025-01-02T00:00:00.000Z'
const query = { to, thread, since }

test('Correo sin secretos y rechazo previo de configuraciones inválidas', async (t) => {
  const smtp = t.mock.method(nodemailer, 'createTransport', () => {
    throw Error()
  })
  const imap = t.mock.method(ImapFlow.prototype, 'connect', async () => {
    throw Error()
  })
  assert.deepEqual(createMail({}).mailStatus(), { sender: '', canSend: false, canRead: false })
  assert.deepEqual(createMail(env).mailStatus(), { sender: from, canSend: true, canRead: true })
  for (const patch of [
    { ONDA_MAIL_USER: 'one@example.com,two@example.com' },
    { ONDA_MAIL_PASSWORD: '' },
    { ONDA_SMTP_PORT: '25', ONDA_IMAP_PORT: '0' },
    { ONDA_SMTP_HOST: 'smtp.example.com:465', ONDA_IMAP_HOST: 'https://example.com' },
  ]) {
    const service = createMail({ ...env, ...patch })
    await assert.rejects(service.sendMail(letter), /configurar/)
    await assert.rejects(service.fetchReplies([query]), /configurar/)
  }
  assert.equal(smtp.mock.callCount(), 0)
  assert.equal(imap.mock.callCount(), 0)
})

test('SMTP rechaza destinatarios múltiples, remitente cambiado, controles y cabeceras inyectadas', async (t) => {
  const smtp = t.mock.method(nodemailer, 'createTransport', () => {
    throw Error()
  })
  for (const invalid of [
    { from: 'another@example.org' },
    { to: to + ',other@example.com' },
    { to: 'Test <test@example.com>' },
    { to: to + '\r\nBcc:other@example.org' },
    { subject: 'Subject\nCc: other@example.com' },
    { subject: 'Fake\u202e' },
    { body: '' },
    { body: 'x'.repeat(65537) },
    { body: 'yes\0no' },
    { messageId: 'bad@example.com\r\nCc:bad@example.com' },
    { inReplyTo: '<a@example.com>,<b@example.com>' },
  ]) {
    await assert.rejects(createMail(env).sendMail({ ...letter, ...invalid }), /válidos/)
  }
  assert.equal(smtp.mock.callCount(), 0)
})

test('SMTP emite únicamente el mensaje plano aprobado, un solo destinatario y TLS', async (t) => {
  const sendMail = t.mock.fn(async (_: unknown) => ({ accepted: [to], rejected: [] }))
  const close = t.mock.fn()
  const smtp = t.mock.method(nodemailer, 'createTransport', () => ({ sendMail, close }))
  const data = {
    ...letter,
    inReplyTo: '<abcd@example.org>',
    cc: 'nobody@example.org',
    html: '<b>ignored</b>',
    attachments: [{}],
  }
  await createMail(env).sendMail(data)
  assert.deepEqual(sendMail.mock.calls[0].arguments[0], {
    from,
    to,
    envelope: { from, to: [to] },
    subject: data.subject,
    text: data.body,
    messageId: '<1493@example.com>',
    inReplyTo: data.inReplyTo,
    references: data.inReplyTo,
  })
  assert.equal(sendMail.mock.callCount(), 1)
  assert.equal(close.mock.callCount(), 1)
  const first = smtp.mock.calls[0].arguments[0] as SMTPTransportOptions
  assert.equal(first.host, 'smtp.gmail.com')
  assert.equal(first.port, 465)
  assert.equal(first.secure, true)
  assert.equal(first.disableUrlAccess, true)
  assert.equal(first.disableFileAccess, true)
  await createMail({ ...env, ONDA_SMTP_PORT: '587' }).sendMail(letter)
  const second = smtp.mock.calls[1].arguments[0] as SMTPTransportOptions
  assert.equal(second.secure, false)
  assert.equal(second.requireTLS, true)
})

test('Un error SMTP no expone credenciales ni reintenta', async (t) => {
  const sendMail = t.mock.fn(async () => {
    throw Error('secret')
  })
  const close = t.mock.fn()
  t.mock.method(nodemailer, 'createTransport', () => ({ sendMail, close }))
  await assert.rejects(
    createMail(env).sendMail(letter),
    (e: Error) => !e.message.includes('secret') && /Enviados/.test(e.message),
  )
  assert.equal(sendMail.mock.callCount(), 1)
  assert.equal(close.mock.callCount(), 1)
})

const envelope = {
  subject: 'Re: ' + letter.subject,
  messageId: '<reply@example.org>',
  from: [{ address: to }],
  to: [{ address: from }],
}
const headers =
  'Subject: ' + envelope.subject + '\r\nFrom: ' + to + '\r\nMessage-ID: ' + envelope.messageId + '\r\n'
const metadata: FetchMessageObject = {
  uid: 1,
  seq: 1,
  internalDate: date,
  envelope,
  headers: Buffer.from(headers),
  bodyStructure: {
    type: 'multipart/mixed',
    childNodes: [
      { type: 'text/plain', part: '1', disposition: 'attachment' },
      { type: 'text/html', part: '2' },
      { type: 'multipart/alternative', childNodes: [{ type: 'text/plain', part: '3.1', size: 17 }] },
    ],
  },
}
function inbox(t: TestContext, messages: Partial<FetchMessageObject>[]) {
  const proto = ImapFlow.prototype
  const connect = t.mock.method(proto, 'connect', async () => {})
  const open = t.mock.method(proto, 'mailboxOpen', async () => ({ readOnly: true }))
  const search = t.mock.method(proto, 'search', async () => messages.map((_, idx) => idx + 1))
  const fetchOne = t.mock.method(proto, 'fetchOne', async (uid: number) => ({
    ...metadata,
    uid,
    ...messages[uid - 1],
  }))
  const download = t.mock.method(proto, 'download', async () => ({
    content: Readable.from(['USD 1.70 per unit']),
  }))
  const close = t.mock.method(proto, 'close', () => {})
  return { connect, open, search, fetchOne, download, close }
}

test('IMAP abre INBOX de solo lectura, filtra por remitente, destinatario, asunto, fecha y descarga solo texto plano', async (t) => {
  const mocks = inbox(t, [{}, {}])
  assert.deepEqual(await createMail(env).fetchReplies([query]), [
    { from: to, subject: envelope.subject, body: 'USD 1.70 per unit', messageId: envelope.messageId, date },
  ])
  assert.deepEqual(mocks.open.mock.calls[0].arguments, ['INBOX', { readOnly: true }])
  assert.deepEqual(mocks.search.mock.calls[0].arguments, [
    { from: to, to: from, subject: thread, since: new Date(since) },
    { uid: true },
  ])
  assert.equal(mocks.download.mock.callCount(), 1)
  assert.deepEqual(mocks.download.mock.calls[0].arguments, [1, '3.1', { uid: true, maxBytes: 65537 }])
  assert.equal(mocks.close.mock.callCount(), 1)
})

test('IMAP descarta terceros, fechas fuera del hilo, rebotes, spam, adjuntos, coincidencias parciales y respuestas automáticas', async (t) => {
  const mocks = inbox(t, [
    { envelope: { ...envelope, from: [{ address: 'unknown@example.com' }] } },
    { envelope: { ...envelope, to: [{ address: 'unknown@example.com' }] } },
    { envelope: { ...envelope, replyTo: [{ address: 'unknown@example.com' }] } },
    { envelope: { ...envelope, subject: 'other ' + thread + '21' } },
    { internalDate: '2024-01-01' },
    { bodyStructure: { type: 'text/plain', size: 65537 } },
    { bodyStructure: { type: 'text/plain', disposition: 'attachment' } },
    { bodyStructure: { type: 'message/rfc822' } },
    ...[
      'Auto-Submitted: auto-replied',
      'From: ' + to,
      'Authentication-Results: mx.example; dmarc=fail',
      'X-Spam-Flag: yes',
    ].map((h) => ({ headers: Buffer.from(headers + h) })),
  ])
  assert.deepEqual(await createMail(env).fetchReplies([query]), [])
  assert.equal(mocks.fetchOne.mock.callCount(), 12)
  assert.equal(mocks.download.mock.callCount(), 0)
})

test('IMAP nunca realiza búsquedas amplias o con consultas vacías y oculta detalles de errores', async (t) => {
  const mocks = inbox(t, [{}])
  const imap = createMail(env)
  assert.deepEqual(await imap.fetchReplies([]), [])
  for (const invalid of [
    { thread: '' },
    { thread: '*' },
    { thread: 'bad\nquery' },
    { to: 'other' },
    { since: 'bad' },
  ]) {
    await assert.rejects(imap.fetchReplies([{ ...query, ...invalid }]), /válida/)
  }
  assert.equal(mocks.connect.mock.callCount(), 0)
  mocks.connect.mock.mockImplementation(async () => {
    throw Error('secret')
  })
  await assert.rejects(
    imap.fetchReplies([query]),
    (e: Error) => /IMAP/.test(e.message) && !e.message.includes('secret'),
  )
  assert.equal(mocks.close.mock.callCount(), 1)
})
