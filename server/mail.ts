import { text } from 'node:stream/consumers'
import { ImapFlow, type FetchMessageObject, type MessageStructureObject } from 'imapflow'
import nodemailer from 'nodemailer'

type Letter = {
  from: string
  to: string
  subject: string
  body: string
  messageId: string
  inReplyTo?: string
}
type Query = { to: string; thread: string; since: string }
type Reply = { from: string; subject: string; body: string; messageId: string; date: string }
const domain = (s: string) =>
  s.length <= 253 &&
  /^[a-z0-9.-]+$/i.test(s) &&
  s.includes('.') &&
  s
    .split('.')
    .every((label) => !!label && label.length <= 63 && !label.startsWith('-') && !label.endsWith('-'))
const address = (s: string) => {
  if (typeof s !== 'string' || s.length > 254 || !/^[a-z0-9_+.-]{1,64}@[a-z0-9.-]+$/i.test(s)) return false
  const [user, host] = s.split('@')
  return domain(host) && !user.includes('..') && !user.startsWith('.') && !user.endsWith('.')
}
const safeHeader = (s: string) =>
  typeof s === 'string' && !!s.trim() && s.length <= 500 && !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(s)
const unsafeText = (s: string) => /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(s.replace(/[\n\r\t]/g, ''))
function headerId(s: string) {
  if (!safeHeader(s)) return ''
  const id = s.startsWith('<') && s.endsWith('>') ? s.slice(1, -1) : s
  return /^[A-Za-z0-9._+=\/-]{1,220}@[A-Za-z0-9.-]{1,253}$/.test(id) ? '<' + id + '>' : ''
}
const maxBytes = 64 * 1024
const timeouts = { connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000 }
const headers = [
  'from',
  'subject',
  'message-id',
  'reply-to',
  'auto-submitted',
  'precedence',
  'authentication-results',
  'x-spam-flag',
]

// Only inline plain text. Never open another message, attachment, or HTML part.
function plainPart(node: MessageStructureObject, depth = 0): string | undefined {
  if (
    depth > 8 ||
    (node.disposition && node.disposition !== 'inline') ||
    node.parameters?.name ||
    node.dispositionParameters?.filename
  )
    return
  if (node.type === 'text/plain') {
    const part = node.part || '1'
    if ((node.size ?? 0) <= maxBytes && /^\d+(\.\d+)*$/.test(part)) return part
  }
  if (node.type.startsWith('multipart/')) {
    for (const child of node.childNodes ?? []) {
      const part = plainPart(child, depth + 1)
      if (part) return part
    }
  }
}
function match(m: FetchMessageObject, q: Query, sender: string) {
  const e = m.envelope
  const subject = e?.subject
  const id = headerId(e?.messageId ?? '')
  const from = e?.from?.[0]?.address
  const received = new Date(m.internalDate ?? '').getTime()
  if (
    !subject ||
    !safeHeader(subject) ||
    !id ||
    e?.from?.length !== 1 ||
    !from ||
    !address(from) ||
    from.toLowerCase() !== q.to.toLowerCase() ||
    !e.to?.some((a) => a.address?.toLowerCase() === sender.toLowerCase()) ||
    e.replyTo?.some((a) => a.address?.toLowerCase() !== q.to.toLowerCase()) ||
    !Number.isFinite(received) ||
    received < Date.parse(q.since) ||
    received > Date.now() + 300000 ||
    !m.bodyStructure ||
    !m.headers ||
    m.headers.length > 32768
  )
    return
  const start = subject.indexOf(q.thread)
  if (start < 0 || /[a-z0-9_-]/i.test(subject.charAt(start - 1) + subject.charAt(start + q.thread.length)))
    return
  const raw = m.headers.toString('utf8').replace(/\r?\n[ \t]+/g, ' ')
  if (
    ['from', 'subject', 'message-id'].some(
      (k) => raw.match(new RegExp('^' + k + ':', 'gim'))?.length !== 1,
    ) ||
    /^auto-submitted:[ \t]*(?!no\b)\S|^precedence:\s*(bulk|junk|list)\b|^x-spam-flag:\s*yes|^authentication-results:.*\b(dmarc|spf|dkim)=(fail|permerror)\b/im.test(
      raw,
    )
  )
    return
  const part = plainPart(m.bodyStructure)
  if (!part) return
  return { part, reply: { from, subject, messageId: id, date: new Date(received).toISOString() } }
}

export function createMail(env: NodeJS.ProcessEnv) {
  function config() {
    const user = env.ONDA_MAIL_USER?.trim() ?? ''
    const pass = env.ONDA_MAIL_PASSWORD ?? ''
    const smtp = { host: env.ONDA_SMTP_HOST ?? 'smtp.gmail.com', port: Number(env.ONDA_SMTP_PORT ?? 465) }
    const imap = { host: env.ONDA_IMAP_HOST ?? 'imap.gmail.com', port: Number(env.ONDA_IMAP_PORT ?? 993) }
    const sender = address(user) ? user : ''
    const ready = !!sender && !!pass.trim() && !/[\r\n\0]/.test(pass)
    return {
      sender,
      auth: { user, pass },
      smtp,
      imap,
      canSend: ready && domain(smtp.host) && [465, 587].includes(smtp.port),
      canRead: ready && domain(imap.host) && [993, 143].includes(imap.port),
    }
  }
  function mailStatus() {
    const { sender, canSend, canRead } = config()
    return { sender, canSend, canRead }
  }
  // The calling route is responsible for the single-use approval of this exact letter.
  async function sendMail({ from, to, subject, body, messageId, inReplyTo }: Letter): Promise<void> {
    const { sender, auth, smtp, canSend } = config()
    if (!canSend) throw Error('Falta configurar el correo saliente.')
    if (
      from !== sender ||
      !address(to) ||
      !safeHeader(subject) ||
      !headerId(messageId) ||
      (inReplyTo !== undefined && !headerId(inReplyTo)) ||
      typeof body !== 'string' ||
      !body.trim() ||
      unsafeText(body) ||
      Buffer.byteLength(body) > maxBytes
    )
      throw Error('La dirección, el asunto o el mensaje no son válidos.')
    try {
      const transport = nodemailer.createTransport({
        ...smtp,
        auth,
        secure: smtp.port === 465,
        requireTLS: true,
        ...timeouts,
        tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
        disableFileAccess: true,
        disableUrlAccess: true,
        logger: false,
        debug: false,
      })
      try {
        const info = await transport.sendMail({
          from,
          to,
          subject,
          text: body,
          messageId: headerId(messageId),
          ...(inReplyTo ? { inReplyTo: headerId(inReplyTo), references: headerId(inReplyTo) } : {}),
          envelope: { from, to: [to] },
        })
        if (
          info.accepted.length !== 1 ||
          String(info.accepted[0]).toLowerCase() !== to.toLowerCase() ||
          info.rejected.length
        )
          throw Error()
      } finally {
        transport.close()
      }
    } catch {
      throw Error('No pudimos confirmar el envío SMTP. Revisá Enviados antes de volver a intentarlo.')
    }
  }
  async function fetchReplies(queries: Query[]): Promise<Reply[]> {
    if (!queries.length) return []
    const { sender, auth, imap, canRead } = config()
    if (!canRead) throw Error('Falta configurar la lectura de correo.')
    if (
      queries.length > 32 ||
      queries.some(
        (q) =>
          !address(q.to) ||
          typeof q.thread !== 'string' ||
          !/^([A-Za-z0-9_-]{8,100}|\[[A-Za-z0-9_-]{8,100}\])$/.test(q.thread) ||
          !Number.isFinite(Date.parse(q.since)),
      )
    )
      throw Error('La consulta de respuestas no es válida.')
    const client = new ImapFlow({
      ...imap,
      auth,
      secure: imap.port === 993,
      doSTARTTLS: imap.port === 143,
      ...timeouts,
      tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
      logger: false,
      disableAutoIdle: true,
      disableCompression: true,
    })
    client.on('error', () => client.close())
    const replies = new Map<string, Reply>()
    try {
      await client.connect()
      const inbox = await client.mailboxOpen('INBOX', { readOnly: true })
      if (!inbox.readOnly) throw Error()
      for (const q of queries) {
        const ids = await client.search(
          { from: q.to, to: sender, subject: q.thread, since: new Date(q.since) },
          { uid: true },
        )
        if (!Array.isArray(ids)) throw Error()
        for (const uid of ids.slice(-12)) {
          const meta = await client.fetchOne(
            uid,
            { envelope: true, bodyStructure: true, internalDate: true, headers },
            { uid: true },
          )
          if (!meta || meta.uid !== uid) continue
          const matched = match(meta, q, sender)
          if (!matched || replies.has(matched.reply.messageId)) continue
          const { content } = await client.download(uid, matched.part, { uid: true, maxBytes: maxBytes + 1 })
          if (!content) continue
          const body = (await text(content)).trim()
          if (!body || Buffer.byteLength(body) > maxBytes || unsafeText(body)) continue
          replies.set(matched.reply.messageId, { ...matched.reply, body })
        }
      }
      return [...replies.values()].sort((a, b) => a.date.localeCompare(b.date))
    } catch {
      throw Error('No se pudo consultar la bandeja de entrada por IMAP. Revisá los permisos de lectura.')
    } finally {
      client.close()
    }
  }
  return { mailStatus, sendMail, fetchReplies }
}
export const { mailStatus, sendMail, fetchReplies } = createMail(process.env)
