import { randomUUID, randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { isDeepStrictEqual } from 'node:util'
import { lookup, supply } from './supply.ts'
import { verifyGmail } from './gmail-session.ts'
import { createMail, fetchReplies, mailStatus, sendMail } from './mail.ts'
import { findContact } from './contact.ts'
import {
  supplierKey,
  singleAddress,
  hostOf,
  type Letter,
  type Answer,
  type Review,
  type Book,
  type Contact,
  type ResponseData,
} from '../src/quotes.ts'
import type { Terms } from '../src/quote-analysis.ts'

export class QuoteError extends Error {}
function requireValid(ok: unknown, reason = 'Revisá los datos de la solicitud.'): asserts ok {
  if (!ok) throw new QuoteError(reason)
}
const clean = (x: unknown, size: number, multiline = false): x is string =>
  typeof x === 'string' &&
  !!x.trim() &&
  x.length <= size &&
  !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(multiline ? x.replace(/[\n\t]/g, '') : x)
const termKeys = ['rate', 'pack', 'minimum', 'quantity', 'setup', 'freight', 'deliveryDays'] as const
function safeTerms(v: unknown): Terms {
  requireValid(v && typeof v === 'object')
  const t = v as Terms
  requireValid(
    [null, 'USD', 'other'].includes(t.currency) &&
      ['same', 'different', 'unknown'].includes(t.scope) &&
      (t.validUntil === null ||
        (typeof t.validUntil === 'string' && /^\d{4}-\d\d-\d\d$/.test(t.validUntil))) &&
      (t.note === '' || clean(t.note, 1000, true)) &&
      termKeys.every(
        (k) =>
          t[k] === null || (typeof t[k] === 'number' && Number.isFinite(t[k]) && t[k] >= 0 && t[k] <= 1e8),
      ),
  )
  return {
    currency: t.currency,
    scope: t.scope,
    validUntil: t.validUntil,
    note: t.note,
    rate: t.rate,
    pack: t.pack,
    minimum: t.minimum,
    quantity: t.quantity,
    setup: t.setup,
    freight: t.freight,
    deliveryDays: t.deliveryDays,
  }
}
async function read<T>(file: string, initial: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return initial
    throw error
  }
}
const stamp = () => new Date().toISOString()
const newThread = () => 'ONDA-' + randomBytes(8).toString('hex').toUpperCase()
const msg = 'Cambió la conversación. Actualizá las cotizaciones y revisá el mensaje de nuevo.'
type Input = Record<string, unknown>
const IO = { supply, lookup, mailStatus, sendMail, fetchReplies, findContact }
export function quoteService(dir = '.onda/quotes', io = IO, verify = verifyGmail) {
  let session: ReturnType<typeof createMail> | undefined
  let connecting = false
  const reviews = new Map<string, { value: Review; revision: number }>()
  const busy = new Set<string>()
  return async function run(id: string, input: Input = { action: 'read' }): Promise<ResponseData> {
    requireValid(/^[0-9a-f]{12}$/.test(id) && (await io.lookup(id)), 'No se encontró la idea.')
    requireValid(!busy.has(id), 'Hay otra operación en curso para esta idea. Esperá unos segundos.')
    busy.add(id)
    try {
      const transport = session ?? io
      const config = transport.mailStatus()
      const identity = await read(join(dir, 'identity.json'), { sender: '' })
      const mail = {
        ...config,
        ...(session ? { temporary: true } : {}),
        sender: config.sender || (singleAddress(identity.sender) ? identity.sender : ''),
      }
      const file = join(dir, id + '.json')
      const book = await read<Book>(file, { revision: 0, answers: [], letters: [], contacts: [] })
      // A crash during SMTP is ambiguous. It must never trigger an automatic retry.
      for (const letter of book.letters) if (letter.status === 'sending') letter.status = 'uncertain'
      const list = await read<Contact[]>('data/contactos-usa.json', [])
      const view = (extra: Partial<ResponseData> = {}): ResponseData => ({
        ...book,
        contacts: [...book.contacts, ...list],
        mail,
        ...extra,
      })
      async function save() {
        book.revision++
        reviews.delete(id)
        await mkdir(dir, { recursive: true, mode: 0o700 })
        const tmp = file + '.' + randomUUID() + '.tmp'
        await writeFile(tmp, JSON.stringify(book), { mode: 0o600, flag: 'wx' })
        await rename(tmp, file)
      }
      const { action } = input
      if (action === 'read') return view()
      requireValid(book.revision === input.revision, msg)
      if (action === 'connect' || action === 'disconnect') {
        requireValid(!connecting && busy.size === 1, 'Esperá a que finalicen las operaciones de correo.')
        if (action === 'disconnect') {
          requireValid(session)
          session = undefined
          reviews.clear()
          const fallback = io.mailStatus()
          return view({
            mail: { ...fallback, sender: fallback.sender || identity.sender || '' },
            notice: 'Se desconectó la cuenta temporal.',
          })
        }
        requireValid(
          !mail.canSend &&
            !mail.canRead &&
            input.confirm === true &&
            singleAddress(input.user) &&
            typeof input.password === 'string',
        )
        connecting = true
        try {
          const user = input.user.trim()
          const password = input.password.replace(/ /g, '')
          await verify(user, password).catch(() => {
            throw new QuoteError(
              'Gmail no confirmó el acceso a SMTP e IMAP. Revisá la cuenta, la contraseña de aplicación y los permisos.',
            )
          })
          session = createMail({ ONDA_MAIL_USER: user, ONDA_MAIL_PASSWORD: password })
          reviews.clear()
          return view({
            mail: { ...session.mailStatus(), temporary: true },
            notice: 'Gmail conectado para esta sesión. Cada envío requiere aprobación.',
          })
        } finally {
          connecting = false
        }
      }
      requireValid(!connecting, 'La conexión con Gmail está en curso.')
      if (action === 'cancel' || action === 'approve') {
        const current = reviews.get(id)
        requireValid(
          current && current.value.token === input.token && current.revision === book.revision,
          msg,
        )
        reviews.delete(id)
        if (action === 'cancel') return view()
        const letter = book.letters.find((l) => l.id === current.value.letter.id)
        requireValid(
          input.confirm === true &&
            Date.now() < current.value.expires &&
            letter?.status === 'draft' &&
            isDeepStrictEqual(input.letter, current.value.letter) &&
            isDeepStrictEqual(current.value.letter, letter),
          'La aprobación venció o el mensaje cambió. Volvé a revisarlo.',
        )
        requireValid(
          (letter.method === 'smtp' && mail.canSend && mail.sender === letter.from) ||
            (letter.method === 'gmail' && !mail.canSend),
          msg,
        )
        letter.started = stamp()
        if (letter.method === 'gmail') {
          letter.status = 'handoff'
          await save()
          return view({ notice: 'El envío queda pendiente en Gmail. Confirmalo acá después de enviarlo.' })
        }
        letter.status = 'sending'
        await save()
        try {
          const prior = book.answers.find((x) => x.id === letter.replyId && x.source === 'imap')
          await transport.sendMail({
            from: letter.from,
            to: letter.to,
            subject: letter.subject,
            body: letter.body,
            messageId: letter.messageId,
            inReplyTo: prior?.messageId,
          })
          letter.status = 'sent'
        } catch {
          letter.status = 'uncertain'
        }
        await save()
        return view({
          notice:
            letter.status === 'sent'
              ? 'El servidor de correo aceptó el envío.'
              : 'Envío sin confirmar. Revisá Enviados antes de continuar. No se reintentará.',
        })
      }
      if (action === 'resolve') {
        const l = book.letters.find((x) => x.id === input.id)
        requireValid(l && ['handoff', 'uncertain'].includes(l.status) && typeof input.sent === 'boolean')
        l.status = input.sent ? 'sent' : 'cancelled'
        await save()
        return view({
          notice: input.sent
            ? 'Envío registrado según tu confirmación.'
            : 'Se registró que el mensaje no salió.',
        })
      }
      if (action === 'sync') {
        requireValid(mail.canRead, 'Configurá IMAP para consultar las respuestas.')
        const sent = book.letters.filter((l) => l.status === 'sent' && l.from === mail.sender && l.started)
        const threads = [...new Map(sent.map((l) => [l.thread, l])).values()].slice(-32)
        const queries = threads.map((l) => ({
          thread: l.thread,
          to: l.to,
          since: sent.find((x) => x.thread === l.thread)!.started!,
        }))
        if (!queries.length) return view({ notice: 'No hay envíos confirmados desde esta cuenta.' })
        const replies = await transport.fetchReplies(queries).catch(() => {
          throw new QuoteError('No se pudo leer el correo. Revisá la configuración de IMAP.')
        })
        let count = 0
        for (const r of replies) {
          const q = queries.find(
            (x) =>
              x.to.toLowerCase() === r.from.toLowerCase() &&
              r.subject.includes('[' + x.thread + ']') &&
              Date.parse(r.date) >= Date.parse(x.since),
          )
          if (!q || !r.messageId || book.answers.some((a) => a.messageId === r.messageId)) continue
          const l = threads.find((x) => x.thread === q.thread)!
          book.answers.push({ ...r, vendor: l.vendor, id: randomUUID(), thread: l.thread, source: 'imap' })
          count++
        }
        if (count) await save()
        return view({
          notice: count
            ? 'Respuestas nuevas para revisar · ' + count
            : 'Sin respuestas nuevas para estos asuntos y remitentes.',
        })
      }
      if (action === 'terms') {
        const answer = book.answers.find((a) => a.id === input.id)
        requireValid(answer, 'No se encontró la respuesta.')
        answer.terms = safeTerms(input.terms)
        await save()
        return view({ notice: 'Condiciones guardadas. Se recalculó la comparación.' })
      }
      requireValid(action === 'review' || action === 'import' || action === 'contact')
      const cache = await io.supply(id)
      const vendor = [
        ...(cache?.offers ?? []),
        ...book.letters.map((l) => l.vendor),
        ...book.answers.map((a) => a.vendor),
      ].find((v) => supplierKey(v) === input.key)
      requireValid(vendor, 'El proveedor cambió. Actualizá la lista.')
      if (action === 'contact') {
        const match = await io.findContact(vendor)
        requireValid(
          match,
          'No encontré un buzón comercial publicado en el sitio oficial. Podés indicar el correo manualmente.',
        )
        book.contacts = [match, ...book.contacts.filter((c) => c.domain !== hostOf(vendor.url))]
        await save()
        return view({ notice: 'Se encontró una dirección comercial. Verificá la fuente antes de usarla.' })
      }
      const related = (x: Letter | Answer) => supplierKey(x.vendor) === input.key
      if (action === 'import') {
        requireValid(clean(input.body, 64000, true), 'Pegá el texto de la respuesta.')
        requireValid(input.from === '' || singleAddress(input.from), 'Revisá la dirección de origen.')
        const sent = book.letters.findLast((l) => related(l) && l.status === 'sent' && l.to === input.from)
        requireValid(
          !book.answers.some((a) => related(a) && a.body.trim() === (input.body as string).trim()),
          'Esta respuesta ya está registrada.',
        )
        book.answers.push({
          id: randomUUID(),
          vendor,
          source: 'manual',
          from: input.from,
          body: input.body,
          date: stamp(),
          subject: sent?.subject ?? 'Respuesta importada',
          thread: sent?.thread ?? newThread(),
        })
        await save()
        return view({ notice: 'Respuesta guardada. Verificá los datos extraídos antes de comparar.' })
      }
      const { to, from, subject, body } = input
      requireValid(
        singleAddress(from) && singleAddress(to) && from.toLowerCase() !== to.toLowerCase(),
        'Indicá un remitente y un único destinatario válidos.',
      )
      requireValid(!mail.canSend || from === mail.sender, 'El remitente no coincide con la cuenta de envío.')
      requireValid(
        clean(subject, 160) && clean(body, 6000, true) && !/\[ONDA-/i.test(subject),
        'Revisá el asunto y el texto. El código de seguimiento se añade al revisar.',
      )
      const reply = book.answers.find((x) => x.id === input.replyId && related(x))
      if (input.replyId)
        requireValid(
          reply?.terms && (!reply.from || reply.from.toLowerCase() === to.toLowerCase()),
          'Revisá primero los términos y el remitente de esta respuesta.',
        )
      const thread = reply?.thread ?? newThread()
      requireValid(
        !book.letters.some((l) => related(l) && ['handoff', 'uncertain', 'sending'].includes(l.status)),
        'Resolvé el envío pendiente antes de iniciar otro.',
      )
      for (const l of book.letters) if (related(l) && l.status === 'draft') l.status = 'cancelled'
      const letter: Letter = {
        from,
        to,
        body,
        subject: subject + ' [' + thread + ']',
        thread,
        created: stamp(),
        status: 'draft',
        id: randomUUID(),
        vendor,
        method: mail.canSend ? 'smtp' : 'gmail',
        messageId: randomUUID() + '@' + from.split('@')[1],
        ...(reply ? { replyId: reply.id } : {}),
      }
      book.letters.push(letter)
      await save()
      const value = { token: randomBytes(32).toString('hex'), expires: Date.now() + 15 * 60000, letter }
      reviews.set(id, { value: structuredClone(value), revision: book.revision })
      return view({ review: value })
    } finally {
      busy.delete(id)
    }
  }
}
type Send = (r: ServerResponse, data: unknown, status?: number) => void
export function quoteRoutes(json: Send, run = quoteService()) {
  return async (req: IncomingMessage, res: ServerResponse, url: URL) => {
    const id = url.pathname.match(/^\/api\/quotes\/([0-9a-f]{12})$/)?.[1]
    if (!id) return json(res, {}, 404)
    if (req.method !== 'POST' && req.method !== 'GET') return json(res, {}, 405)
    if (
      req.headers['x-onda-quotes'] !== '1' ||
      (req.method === 'POST' &&
        (req.headers.origin !== 'http://' + req.headers.host ||
          req.headers['content-type'] !== 'application/json'))
    )
      return json(res, {}, 403)
    try {
      if (req.method === 'GET') return json(res, await run(id))
      const chunks: Buffer[] = []
      let size = 0
      for await (const c of req) {
        size += c.length
        if (size > 270000) return json(res, { error: 'Mensaje demasiado extenso.' }, 413)
        chunks.push(c)
      }
      const input = JSON.parse(Buffer.concat(chunks).toString())
      requireValid(input && typeof input === 'object' && !Array.isArray(input))
      return json(res, await run(id, input))
    } catch (e) {
      if (e instanceof QuoteError) return json(res, { error: e.message }, 409)
      return json(res, { error: 'No se pudo completar la operación. Actualizá antes de reintentar.' }, 502)
    }
  }
}
