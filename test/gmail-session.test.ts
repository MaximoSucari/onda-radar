import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import nodemailer, { type SMTPTransportOptions } from 'nodemailer'
import { ImapFlow } from 'imapflow'
import { verifyGmail } from '../server/gmail-session.ts'

const user = 'buyer@example.org'
const password = 'abcd efgh ijkl mnop'
function mocks(t: TestContext) {
  const verify = t.mock.fn(async () => true)
  const send = t.mock.fn()
  const closeSmtp = t.mock.fn()
  const smtp = t.mock.method(nodemailer, 'createTransport', () => ({
    verify,
    sendMail: send,
    close: closeSmtp,
  }))
  const logout = t.mock.method(ImapFlow.prototype, 'logout', async () => true)
  const connect = t.mock.method(ImapFlow.prototype, 'connect', async function (this: ImapFlow) {
    this.authenticated = true
    if (this.options.verifyOnly) await this.logout()
  })
  const closeImap = t.mock.method(ImapFlow.prototype, 'close', () => {})
  const open = t.mock.method(ImapFlow.prototype, 'mailboxOpen', async () => {
    throw Error()
  })
  const read = t.mock.method(ImapFlow.prototype, 'fetchOne', async () => {
    throw Error()
  })
  t.after(() => {
    assert.equal(send.mock.callCount(), 0)
    assert.equal(open.mock.callCount(), 0)
    assert.equal(read.mock.callCount(), 0)
  })
  return { verify, smtp, closeSmtp, connect, logout, closeImap }
}

test('Gmail limita la verificación a los dos servidores TLS de Google y termina ambas conexiones', async (t) => {
  const m = mocks(t)
  await verifyGmail(' ' + user + ' ', password)
  const smtp = m.smtp.mock.calls[0].arguments[0] as SMTPTransportOptions
  const imap = (m.connect.mock.calls[0].this as ImapFlow).options
  assert.equal(smtp.host, 'smtp.gmail.com')
  assert.equal(smtp.port, 465)
  assert.equal(smtp.forceAuth, true)
  assert.equal(imap.host, 'imap.gmail.com')
  assert.equal(imap.port, 993)
  assert.equal(imap.verifyOnly, true)
  assert.equal(imap.includeMailboxes, false)
  for (const config of [smtp, imap]) {
    assert.equal(config.secure, true)
    assert.equal(config.tls?.rejectUnauthorized, true)
    assert.equal(config.logger, false)
    assert.deepEqual(config.auth, { user, pass: 'abcdefghijklmnop' })
  }
  for (const op of [m.verify, m.closeSmtp, m.connect, m.logout, m.closeImap])
    assert.equal(op.mock.callCount(), 1)
})

test('El formato inválido se rechaza sin conectar a Google', async (t) => {
  const m = mocks(t)
  for (const name of ['', user + ', another@example.org', user + '\r\n', 'sender', 'a@host']) {
    await assert.rejects(verifyGmail(name, password), /dirección/)
  }
  for (const pass of [
    '',
    'abcdefghijklmn12',
    'a'.repeat(15),
    'a'.repeat(17),
    password + '\n',
    'abc defg! ijkl mnop',
  ]) {
    await assert.rejects(verifyGmail(user, pass), /16 letras/)
  }
  assert.equal(m.smtp.mock.callCount() + m.connect.mock.callCount(), 0)
})
test('Si falla SMTP, cierra el transporte, no prueba IMAP y oculta detalles del servidor', async (t) => {
  const m = mocks(t)
  m.verify.mock.mockImplementation(async () => {
    throw Error(user + ' ' + password)
  })
  await assert.rejects(
    verifyGmail(user, password),
    (e: Error) => /SMTP/.test(e.message) && !e.message.includes(user) && !e.message.includes(password),
  )
  assert.equal(m.closeSmtp.mock.callCount(), 1)
  assert.equal(m.connect.mock.callCount(), 0)
})
test('Una autenticación IMAP fallida impide habilitar la sesión y no revela secretos', async (t) => {
  const m = mocks(t)
  m.connect.mock.mockImplementation(async () => {
    throw Error(user + ' ' + password)
  })
  await assert.rejects(
    verifyGmail(user, password),
    (e: Error) => /IMAP/.test(e.message) && !e.message.includes(user) && !e.message.includes(password),
  )
  assert.equal(m.closeImap.mock.callCount(), 1)
  m.connect.mock.mockImplementation(async () => {})
  await assert.rejects(verifyGmail(user, 'abcdefghijklmnop'), /IMAP/)
  assert.equal(m.closeImap.mock.callCount(), 2)
})
