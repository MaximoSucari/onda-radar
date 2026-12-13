import { api as ondaRequest } from './api.ts'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  Mail,
  RefreshCw,
  Send,
  ShieldCheck,
  FlaskConical,
  ClipboardPaste,
  Search,
  ChevronRight,
  Store,
} from 'lucide-react'
import { enterStore } from './commerce.ts'
import { hosted } from './hosted.ts'
import { Modal, External } from './ui.tsx'
import {
  supplierKey,
  hostOf,
  ranking,
  proposal,
  singleAddress,
  gmailCompose,
  today,
  type Answer,
  type Envelope,
  type Letter,
  type ResponseData,
  type Review,
} from './quotes.ts'
import { parseTerms } from './parse-terms.ts'
import { assess, type Terms } from './quote-analysis.ts'
import type { Opportunity } from './research.ts'
import type { Vendor, Inputs } from './supply.ts'
import './quotes.css'

const cash = (n: number) => 'USD ' + n.toLocaleString('es-AR', { maximumFractionDigits: 4 })
const date = (s: string) =>
  new Date(s).toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const statuses = {
  draft: 'Borrador',
  sending: 'Verificar envío',
  uncertain: 'Envío sin confirmar',
  sent: 'Enviado',
  handoff: 'Pendiente en Gmail',
  cancelled: 'Descartado',
}
const subjectLine = (l: Letter) => l.subject.replace(/ \[ONDA-[A-F0-9]+\]$/, '')
const cents = (v: number) => Math.round(v * 100) / 100
type Props = {
  o: Opportunity
  vendors: Vendor[]
  a: Inputs
  selected?: Vendor
  apply: (v: Vendor, a: Inputs) => void
  locked?: boolean
}
type Execute = (payload?: Record<string, unknown>) => Promise<ResponseData | undefined>
async function request(id: string, payload?: Record<string, unknown>) {
  const response = await ondaRequest('/api/quotes/' + id, {
    method: payload ? 'POST' : 'GET',
    headers: { 'x-onda-quotes': '1', 'Content-Type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined,
  })
  const data = await response.json()
  if (!response.ok) throw Error(data.error || 'No se pudo leer la conversación.')
  return data as ResponseData
}
function simulated(vendors: Vendor[], a: Inputs): ResponseData {
  const answers = vendors.slice(0, 2).map((vendor, i): Answer => {
    const rate = cents([1.45, 1.38][i] * vendor.pack)
    const quantity =
      vendor.basis === 'monthly' || vendor.basis === 'once'
        ? 1
        : Math.ceil((a.sales * vendor.perSale) / vendor.pack)
    const terms: Terms = {
      rate,
      quantity,
      minimum: 1,
      pack: vendor.pack,
      freight: i ? 36 : 18,
      deliveryDays: i ? 14 : 10,
      validUntil: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      setup: i ? 25 : 0,
      currency: 'USD',
      note: 'Ejemplo de prueba',
      scope: 'same',
    }
    const body = `Quantity: ${quantity} packs\nPack size: ${terms.pack} units\nPrice per pack: USD ${rate}\nMOQ: 1 pack\nSetup: USD ${terms.setup}\nFreight: USD ${terms.freight}\nTotal delivery: ${terms.deliveryDays} business days\nValid until: ${terms.validUntil}`
    return {
      id: String(i),
      vendor,
      from: 'vendor' + (i + 1) + '@example.org',
      subject: 'Ejemplo simulado',
      thread: 'demo',
      source: 'manual',
      date: new Date().toISOString(),
      body,
      terms,
    }
  })
  return {
    revision: 0,
    letters: [],
    contacts: [],
    mail: { sender: 'demo@example.org', canRead: false, canSend: false },
    answers,
  }
}
export function Quotes(props: Props) {
  const { o, selected, vendors, a, locked, apply } = props
  const [current, set] = useState<ResponseData>()
  const [busy, wait] = useState(false)
  const [demo, simulate] = useState(
    () => hosted || new URLSearchParams(location.search).get('example') === '1',
  )
  const [chosen, choose] = useState(selected ? supplierKey(selected) : '')
  const [error, fail] = useState('')
  const [connecting, connect] = useState(false)
  const [review, preview] = useState<Review>()
  const [notice, notify] = useState('')
  const pending = useRef(false)
  const run: Execute = async (payload) => {
    if (hosted || pending.current || (demo && payload)) return
    pending.current = true
    wait(true)
    fail('')
    notify('')
    try {
      const data = await request(o.id, payload ? { ...payload, revision: current?.revision } : undefined)
      set(data)
      notify(data.notice ?? '')
      if (data.review) preview(data.review)
      return data
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Actualizá para verificar el estado de la operación.')
    } finally {
      pending.current = false
      wait(false)
    }
  }
  useEffect(() => {
    if (!demo && !current) void run()
  }, [o.id, demo])
  useEffect(() => {
    if (
      demo ||
      review ||
      connecting ||
      !current?.mail.canRead ||
      !current.letters.some((l) => l.status === 'sent')
    )
      return
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && !pending.current) void run({ action: 'sync' })
    }, 120000)
    return () => clearInterval(timer)
  }, [current, review, demo, connecting])
  const data = demo ? (vendors.length ? simulated(vendors, a) : undefined) : current
  if (!data)
    return (
      <div className="card rfq-empty">
        {error || 'Abriendo las cotizaciones…'}{' '}
        {error && (
          <button className="link" onClick={() => void run()}>
            Reintentar
          </button>
        )}
      </div>
    )
  const rows = ranking(data.answers, a)
  const ranked = rows.filter((row) => row.result)
  const byKey = new Map(rows.map((r) => [supplierKey(r.answer.vendor), r]))
  const list = [
    ...new Map(
      [...vendors, ...data.letters.map((x) => x.vendor), ...data.answers.map((x) => x.vendor)].map((v) => [
        supplierKey(v),
        v,
      ]),
    ).values(),
  ]
  const sorted = [...list].sort(
    (x, y) =>
      (byKey.has(supplierKey(x)) ? rows.indexOf(byKey.get(supplierKey(x))!) : 10000) -
      (byKey.has(supplierKey(y)) ? rows.indexOf(byKey.get(supplierKey(y))!) : 10000),
  )
  const visible = sorted.filter((v) => !demo || byKey.has(supplierKey(v)))
  const active = visible.find((v) => supplierKey(v) === chosen) ?? visible[0]
  const toggle = () => {
    choose(!demo && vendors.length ? supplierKey(vendors[0]) : '')
    const url = new URL(location.href)
    if (demo) url.searchParams.delete('example')
    else url.searchParams.set('example', '1')
    history.replaceState(null, '', url.pathname + url.search)
    simulate(!demo)
    notify('')
    fail('')
  }
  async function approve() {
    if (hosted || !review || busy) return
    const { token, letter } = review
    // Opening an empty tab in the click gesture keeps Gmail usable with popup blockers.
    const tab = letter.method === 'gmail' ? window.open('about:blank', '_blank') : null
    if (tab) tab.opener = null
    const result = await run({ action: 'approve', confirm: true, letter, token })
    preview(undefined)
    const sent = result?.letters.find((l) => l.id === letter.id)
    if (tab) {
      if (sent?.status === 'handoff') tab.location.replace(gmailCompose(sent))
      else tab.close()
    }
  }
  return (
    <div className="rfq">
      <div className="rfq-bar">
        <div>
          <h2>Cotizaciones</h2>
          <p>
            {hosted
              ? 'Datos simulados · Probá la negociación sin conectar tu correo ni enviar mensajes.'
              : demo
                ? 'Datos simulados · Envíos y guardado desactivados'
                : (data.mail.canSend ? 'Envío por SMTP con aprobación' : 'Envío manual en Gmail') +
                  ' · ' +
                  (data.mail.canRead ? 'Lectura IMAP' : 'Importación manual')}
          </p>
        </div>
        {!hosted && (
          <button className="button" disabled={busy || vendors.length < 2} onClick={toggle}>
            <FlaskConical size={16} />
            {demo ? 'Salir de la demo' : 'Ver ejemplo'}
          </button>
        )}
        {!demo && !data.mail.canSend && !data.mail.canRead && (
          <button className="button" disabled={busy} onClick={() => connect(true)}>
            <Mail size={15} />
            Conectar Gmail
          </button>
        )}
        {!demo && data.mail.temporary && (
          <button className="link" disabled={busy} onClick={() => void run({ action: 'disconnect' })}>
            Desconectar Gmail
          </button>
        )}
        {!demo && data.mail.canRead && (
          <button className="button" disabled={busy} onClick={() => void run({ action: 'sync' })}>
            <RefreshCw size={15} />
            Sincronizar correo
          </button>
        )}
      </div>
      {connecting && (
        <ConnectGmail
          sender={data.mail.sender}
          busy={busy}
          error={error}
          run={run}
          close={() => {
            if (!busy) connect(false)
          }}
        />
      )}
      {!demo && !data.mail.canSend && (
        <details className="rfq-hint">
          <summary>Cómo habilitar el envío y la lectura desde Onda</summary>
          <p>
            Podés abrir el mensaje en Gmail después de aprobarlo y pegar la respuesta acá. Para enviar desde
            Onda tocá Conectar Gmail. Como alternativa, también podés configurar SMTP e IMAP en el archivo
            privado .env. Para Gmail usá una{' '}
            <External href="https://support.google.com/accounts/answer/185833">
              contraseña de aplicación
            </External>{' '}
            si tu cuenta lo permite. Onda revisa los hilos enviados cada dos minutos mientras esta vista está
            abierta y visible.
          </p>
        </details>
      )}
      {error && (
        <p className="warn" role="alert">
          {error}{' '}
          <button className="link" disabled={busy} onClick={() => void run()}>
            Actualizar
          </button>
        </p>
      )}
      {notice && (
        <p role="status" className="rfq-message">
          {notice}
        </p>
      )}
      {demo && (
        <p className="rfq-message">
          Simulación con valores ficticios para {a.sales} ventas. Los proveedores no enviaron estas
          respuestas.
        </p>
      )}
      {active ? (
        <div className="rfq-grid">
          <section className="card rfq-list">
            <div>
              <h3>
                {ranked.length} {ranked.length === 1 ? 'oferta comparable' : 'ofertas comparables'}
              </h3>
              <p>
                {ranked.length
                  ? 'Primero, mayor caja tras pagar el pedido. A igual caja, entrega más rápida.'
                  : 'Las respuestas revisadas se ordenan por caja y plazo total.'}
              </p>
            </div>
            {visible.map((v) => {
              const k = supplierKey(v),
                row = byKey.get(k),
                last = data.letters.findLast((l) => supplierKey(l.vendor) === k && l.status !== 'cancelled')
              const contact = data.contacts.find((c) => c.domain === hostOf(v.url))
              return (
                <button
                  key={k}
                  aria-pressed={k === supplierKey(active)}
                  disabled={busy}
                  onClick={() => {
                    choose(k)
                    notify('')
                    fail('')
                  }}
                >
                  <span>
                    <strong>{v.vendor}</strong>
                    {row?.result ? (
                      <small>
                        {row === ranked[0] && ranked.length > 1 ? 'Recomendada · ' : ''}
                        {cash(row.result.purchase)} por pedido · {row.answer.terms!.deliveryDays} días hábiles
                      </small>
                    ) : (
                      <small>
                        {row
                          ? row.issues[0]
                          : last
                            ? statuses[last.status]
                            : contact
                              ? 'Correo disponible'
                              : 'Buscar contacto'}
                      </small>
                    )}
                  </span>
                  {row?.result ? (
                    <span>
                      <b>{cash(row.result.cash)}</b>
                      <small>Caja</small>
                    </span>
                  ) : (
                    <ChevronRight size={16} />
                  )}
                </button>
              )
            })}
          </section>
          <Conversation
            key={supplierKey(active) + String(demo) + data.mail.sender + data.mail.canSend}
            {...{ o, v: active, data, demo, a, busy, run, locked, apply }}
          />
        </div>
      ) : (
        <p className="card rfq-empty">
          Las conversaciones aparecerán cuando el agente encuentre proveedores.
        </p>
      )}
      {review && (
        <Approval
          letter={review.letter}
          busy={busy}
          approve={() => void approve()}
          close={() => {
            if (!busy) {
              preview(undefined)
              void run({ action: 'cancel', token: review.token })
            }
          }}
        />
      )}
    </div>
  )
}
function Approval({
  letter: l,
  busy,
  approve,
  close,
}: {
  letter: Envelope & { method?: Letter['method'] }
  busy: boolean
  approve: () => void
  close: () => void
}) {
  const [checked, set] = useState(false)
  const smtp = l.method === 'smtp'
  return (
    <Modal title="Revisar un mensaje" close={close}>
      <div className="rfq-review">
        <p>
          <ShieldCheck size={17} />{' '}
          {hosted
            ? 'Simulación · Direcciones de prueba'
            : smtp
              ? 'Un correo por SMTP'
              : 'Un borrador para abrir en Gmail'}
        </p>
        <dl>
          <dt>De</dt>
          <dd>{l.from}</dd>
          <dt>Para</dt>
          <dd>{l.to}</dd>
          <dt>Asunto</dt>
          <dd>{l.subject}</dd>
        </dl>
        <small>Sin CC, CCO ni adjuntos. Todos los enlaces aparecen en el texto.</small>
        <pre>{l.body}</pre>
        <small>
          {hosted
            ? 'La aprobación se simula en el navegador. No se envía ningún correo.'
            : smtp
              ? 'Esta aprobación se usa una sola vez y vence en 15 minutos.'
              : 'Antes de enviar en Gmail, verificá la cuenta, la firma y el contenido final.'}
        </small>
        <label>
          <input type="checkbox" disabled={busy} checked={checked} onChange={(e) => set(e.target.checked)} />
          Revisé el remitente, el destinatario y el mensaje completo.
        </label>
        <div className="rfq-actions">
          <button disabled={busy} className="button" onClick={close}>
            Volver a editar
          </button>
          <button disabled={busy || !checked} className="primary" onClick={approve}>
            <Send size={16} />
            {hosted
              ? 'Simular aprobación'
              : busy
                ? 'Procesando…'
                : smtp
                  ? 'Aprobar y enviar'
                  : 'Aprobar y abrir Gmail'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
type ConversationProps = Omit<Props, 'vendors' | 'selected'> & {
  v: Vendor
  data: ResponseData
  demo: boolean
  busy: boolean
  run: Execute
}
function Conversation({ o, v, a, data, demo, busy, run, locked, apply }: ConversationProps) {
  const key = supplierKey(v)
  const match = (m: Answer | Letter) => supplierKey(m.vendor) === key
  const answers = data.answers.filter(match).sort((x, y) => y.date.localeCompare(x.date))
  const latest = answers[0]
  const letters = data.letters
    .filter(match)
    .filter((l) => l.status !== 'cancelled')
    .reverse()
  const last = letters[0]
  const outstanding = last && ['handoff', 'uncertain', 'sending'].includes(last.status)
  const contact = data.contacts.find((c) => c.domain === hostOf(v.url))
  const [view, show] = useState<'write' | 'paste' | 'terms' | 'reply' | 'history'>(
    latest ? 'terms' : last && last.status !== 'draft' ? 'history' : 'write',
  )
  const [from, setFrom] = useState(data.mail.sender || last?.from || '')
  const [to, setTo] = useState(latest?.from || last?.to || contact?.email || '')
  const [text, write] = useState('')
  const [edited, edit] = useState<{ subject: string; body: string }>()
  const [dirty, setDirty] = useState(false)
  const [storeError, setStoreError] = useState(false)
  const [exampleReview, reviewExample] = useState<Envelope>()
  const [approved, approveExample] = useState<Envelope>()
  const [restored, restore] = useState(!!last && last.status === 'draft')
  const negotiating = view === 'reply' || (view === 'write' && restored && !!last?.replyId)
  const answer = negotiating ? latest : undefined
  const suggestion = proposal(o, v, a, answer)
  const draft = edited ?? (restored && last ? { subject: subjectLine(last), body: last.body } : suggestion)
  const changeMode = (mode: typeof view) => {
    approveExample(undefined)
    edit(undefined)
    restore(false)
    show(mode)
    if (mode === 'reply' && latest?.from) setTo(latest.from)
  }
  const next = latest?.terms ? assess(latest.vendor, a, latest.terms, today()) : null
  const refreshContact = async () => {
    const res = await run({ action: 'contact', key })
    if (res) setTo(res.contacts.find((c) => c.domain === hostOf(v.url))?.email ?? '')
  }
  const submit = async () => {
    const response = await run({ action: 'import', key, from: to, body: text })
    if (response) {
      write('')
      changeMode('terms')
    }
  }
  useEffect(() => {
    if (latest && !demo) {
      edit(undefined)
      restore(false)
      show('terms')
    }
  }, [latest?.id])
  useEffect(() => {
    if (outstanding || (last?.status === 'sent' && (!latest || latest.date < (last.started ?? last.created))))
      show('history')
  }, [last?.status])
  return (
    <section className="card rfq-main">
      <div className="rfq-heading">
        <span>
          <h2>{v.vendor}</h2>
          <p>
            {v.item} · <External href={v.url}>Ver ficha</External>
          </p>
        </span>
      </div>
      <div className="rfq-tabs">
        <button
          disabled={busy || (demo && !hosted) || outstanding}
          aria-pressed={view === 'write'}
          onClick={() => changeMode('write')}
        >
          <Mail size={15} />
          Solicitar
        </button>
        {!hosted && (
          <button disabled={busy || demo} aria-pressed={view === 'paste'} onClick={() => changeMode('paste')}>
            <ClipboardPaste size={15} />
            Cargar respuesta
          </button>
        )}
        {latest && (
          <button disabled={busy} aria-pressed={view === 'terms'} onClick={() => changeMode('terms')}>
            Oferta
          </button>
        )}
        {latest?.terms && (
          <button
            disabled={busy || outstanding || dirty}
            aria-pressed={view === 'reply'}
            onClick={() => changeMode('reply')}
          >
            Negociar
          </button>
        )}
        <button disabled={busy} aria-pressed={view === 'history'} onClick={() => changeMode('history')}>
          Historial ({letters.length + answers.length})
        </button>
      </div>
      {outstanding && (
        <div className="rfq-pending">
          <b>{statuses[last.status]}</b>
          <p>Revisá tu carpeta de enviados. Onda no reintenta el envío automáticamente.</p>
          <div className="rfq-actions">
            {last.status === 'handoff' && (
              <External href={gmailCompose(last)}>Abrir borrador en Gmail</External>
            )}
            <button
              className="button"
              disabled={busy}
              onClick={() => void run({ action: 'resolve', id: last.id, sent: true })}
            >
              Confirmo que lo envié
            </button>
            <button
              className="link"
              disabled={busy}
              onClick={() => void run({ action: 'resolve', id: last.id, sent: false })}
            >
              No se envió
            </button>
          </div>
        </div>
      )}
      {(view === 'write' || view === 'reply') && !outstanding && (
        <div className="rfq-form">
          <div className="rfq-pair">
            <label>
              Remitente
              <input
                type="email"
                value={from}
                readOnly={data.mail.canSend || demo}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label>
              Destinatario
              <input
                type="email"
                value={to}
                readOnly={!!answer?.from || demo}
                placeholder="ventas@proveedor.com"
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
          </div>
          {demo ? (
            <p>Borrador simulado. No se puede enviar.</p>
          ) : contact?.email === to ? (
            <p>
              {contact.suggested
                ? 'Correo sugerido por el agente. Confirmá que figure en la fuente'
                : 'Correo comercial'}{' '}
              · <External href={contact.source}>Ver fuente del proveedor</External> · {contact.checked}
            </p>
          ) : (
            <p>
              {to
                ? 'Dirección ingresada o recibida. Verificala antes de aprobar.'
                : 'Falta un correo comercial confirmado.'}{' '}
              {!answer?.from &&
                !['faire.com', 'thomasnet.com', 'apps.shopify.com', 'aws.amazon.com'].includes(
                  hostOf(v.url),
                ) && (
                  <button className="link" disabled={busy} onClick={() => void refreshContact()}>
                    <Search size={13} />
                    {busy ? 'Consultando…' : 'Buscar correo oficial'}
                  </button>
                )}
            </p>
          )}
          {negotiating && (
            <p className="rfq-message">
              Se prioriza aclarar datos faltantes, pedir que bonifiquen un cargo o proponer un 5 % de
              descuento. Podés editar la oferta.
            </p>
          )}
          <label>
            Asunto
            <input
              maxLength={160}
              value={draft.subject}
              onChange={(e) => edit({ ...draft, subject: e.target.value })}
            />
          </label>
          <label>
            Mensaje en inglés
            <textarea
              rows={11}
              maxLength={6000}
              spellCheck={false}
              value={draft.body}
              onChange={(e) => edit({ ...draft, body: e.target.value })}
            />
          </label>
          <div className="rfq-actions">
            <button
              className="link"
              disabled={busy}
              onClick={() => {
                edit(undefined)
                restore(false)
              }}
            >
              Usar sugerencia
            </button>
            <button
              className="primary"
              disabled={
                (demo && !hosted) ||
                busy ||
                !singleAddress(to) ||
                !singleAddress(from) ||
                !draft.body.trim() ||
                !draft.subject.trim()
              }
              onClick={() => {
                if (hosted) reviewExample({ from, to, ...draft })
                else void run({ action: 'review', key, from, to, ...draft, replyId: answer?.id })
              }}
            >
              Revisar mensaje <ArrowRight size={16} />
            </button>
          </div>
          {hosted ? (
            approved?.subject === draft.subject &&
            approved.body === draft.body && (
              <p className="rfq-message" role="status">
                Aprobación simulada. No se envió ningún mensaje.
              </p>
            )
          ) : (
            <p>La vista previa incluye el código del hilo. Cada correo requiere su propia aprobación.</p>
          )}
          {hosted && exampleReview && (
            <Approval
              letter={exampleReview}
              busy={false}
              approve={() => {
                approveExample(exampleReview)
                reviewExample(undefined)
              }}
              close={() => reviewExample(undefined)}
            />
          )}
        </div>
      )}
      {view === 'paste' && (
        <div className="rfq-form">
          <h3>Importar una respuesta</h3>
          <p>
            Pegá solo la respuesta correspondiente a esta ficha, sin el mensaje previo. La extracción se hace
            en tu equipo. Si el presupuesto llegó en PDF, copiá sus condiciones.
          </p>
          <label>
            Correo de origen (opcional)
            <input type="email" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label>
            Respuesta del proveedor
            <textarea
              rows={10}
              maxLength={64000}
              value={text}
              placeholder="Pegá la cotización en inglés o español…"
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <button className="primary" disabled={busy || demo || !text.trim()} onClick={() => void submit()}>
            Extraer condiciones <ArrowRight size={16} />
          </button>
        </div>
      )}
      {view === 'terms' && latest && (
        <>
          {dirty && latest.terms && (
            <p className="rfq-message">
              Hay cambios sin confirmar. Guardalos para actualizar la comparación y la contraoferta.
            </p>
          )}
          {!dirty && next?.result && next.vendor && (
            <div className="rfq-stats">
              <div>
                <small>Total proveedor</small>
                <strong>{cash(next.result.purchase)}</strong>
              </div>
              <div>
                <small>Caja al cierre</small>
                <strong>{cash(next.result.cash)}</strong>
              </div>
              <div>
                <small>Margen estimado</small>
                <strong>{cents(next.result.margin).toLocaleString('es-AR')} %</strong>
              </div>
              <div className="rfq-actions">
                <button className="button" disabled={outstanding || busy} onClick={() => changeMode('reply')}>
                  Preparar contraoferta
                </button>
                {!locked && !demo && (
                  <button className="button" disabled={busy} onClick={() => apply(next.vendor!, a)}>
                    <Check size={16} />
                    Usar oferta en proyecto
                  </button>
                )}
                {!demo && (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      setStoreError(!enterStore(o.id, { offer: next.vendor!, inputs: a, quoted: true }))
                    }
                  >
                    <Store size={16} />
                    Crear tienda con esta oferta
                  </button>
                )}
              </div>
              {storeError && (
                <p role="alert">
                  No se pudo guardar la selección. Habilitá el almacenamiento del navegador e intentá de
                  nuevo.
                </p>
              )}
              <p>
                {demo
                  ? 'Condiciones de ejemplo. Probá generar una contraoferta sin enviar nada.'
                  : 'Elegirla guarda la simulación con estos costos. No acepta la oferta ni realiza pedidos.'}
              </p>
            </div>
          )}
          <TermsForm
            key={latest.id}
            setDirty={setDirty}
            answer={latest}
            demo={demo}
            busy={busy}
            run={run}
            a={a}
          />
        </>
      )}
      {view === 'history' && (
        <div className="rfq-history">
          {!letters.length && !answers.length && <p>No hay mensajes ni respuestas para este proveedor.</p>}
          {[...letters, ...answers]
            .sort((x, y) =>
              ('date' in y ? y.date : y.created).localeCompare('date' in x ? x.date : x.created),
            )
            .map((x) => (
              <details key={x.id}>
                <summary>
                  {'status' in x
                    ? statuses[x.status]
                    : demo
                      ? 'Simulación'
                      : x.source === 'imap'
                        ? 'Respuesta IMAP'
                        : 'Importación manual'}{' '}
                  · {date('date' in x ? x.date : x.created)}
                </summary>
                <p>
                  {x.from} {'to' in x ? ' → ' + x.to : ''}
                </p>
                <b>{x.subject}</b>
                <pre>{x.body}</pre>
              </details>
            ))}
        </div>
      )}
    </section>
  )
}

function TermsForm({
  setDirty,
  answer,
  demo,
  busy,
  run,
  a,
}: {
  setDirty: (v: boolean) => void
  answer: Answer
  demo: boolean
  busy: boolean
  run: Execute
  a: Inputs
}) {
  const [terms, edit] = useState<Terms>(() => answer.terms ?? parseTerms(answer.body))
  useEffect(() => {
    setDirty(
      !!answer.terms &&
        Object.keys(terms).some((k) => terms[k as keyof Terms] !== answer.terms![k as keyof Terms]),
    )
    return () => setDirty(false)
  }, [terms, answer.terms])
  const { issues } = assess(answer.vendor, a, terms, today())
  const controls = [
    ['rate', 'Precio por pack'],
    ['quantity', 'Packs cotizados'],
    ['pack', 'Piezas por pack'],
    ['minimum', 'Mínimo en packs'],
    ['setup', 'Preparación total'],
    ['freight', 'Flete total'],
    ['deliveryDays', 'Días hábiles hasta entrega'],
  ] as const
  return (
    <div className="rfq-form">
      <details open={!answer.terms}>
        <summary>
          {demo ? 'Respuesta simulada' : answer.source === 'imap' ? 'Respuesta de correo' : 'Texto importado'}{' '}
          · {date(answer.date)}
        </summary>
        <p>{answer.from}</p>
        <pre>{answer.body}</pre>
      </details>
      <h3>Condiciones de la oferta</h3>
      <p>
        Revisá los importes antes de compararlos. Cargá 0 solo si el proveedor lo confirmó. Si se vende por
        unidad, un pack equivale a una pieza. Para licencias indicá la cantidad de planes.
      </p>
      <div className="rfq-values">
        <label>
          Moneda
          <select
            disabled={demo}
            value={terms.currency ?? ''}
            onChange={(e) => edit({ ...terms, currency: (e.target.value as Terms['currency']) || null })}
          >
            <option value="">Sin confirmar</option>
            <option value="USD">USD</option>
            <option value="other">Otra</option>
          </select>
        </label>
        {controls.map(([k, title]) => (
          <label key={k}>
            {title}
            <input
              disabled={demo}
              type="number"
              min="0"
              step={['rate', 'setup', 'freight'].includes(k) ? 'any' : 1}
              value={terms[k] ?? ''}
              placeholder="Pendiente"
              onChange={(e) => edit({ ...terms, [k]: e.target.value === '' ? null : e.target.valueAsNumber })}
            />
          </label>
        ))}
        <label>
          Vigente hasta
          <input
            type="date"
            disabled={demo}
            value={terms.validUntil ?? ''}
            onChange={(e) => edit({ ...terms, validUntil: e.target.value || null })}
          />
        </label>
      </div>
      <label>
        ¿Cubre lo solicitado, con el mismo alcance y destino?
        <select
          disabled={demo}
          value={terms.scope}
          onChange={(e) => edit({ ...terms, scope: e.target.value as Terms['scope'] })}
        >
          <option value="unknown">Por confirmar</option>
          <option value="same">Sí, es comparable</option>
          <option value="different">No, hay diferencias</option>
        </select>
      </label>
      <label>
        Condiciones y observaciones
        <input
          disabled={demo}
          maxLength={1000}
          value={terms.note}
          onChange={(e) => edit({ ...terms, note: e.target.value })}
        />
      </label>
      {issues.length > 0 && <p className="rfq-message">Fuera de la comparación · {issues.join(' · ')}</p>}
      {!demo && (
        <button
          className="primary"
          disabled={busy}
          onClick={() => void run({ action: 'terms', id: answer.id, terms })}
        >
          <Check size={16} />
          {issues.length ? 'Guardar para pedir aclaraciones' : 'Confirmar y comparar'}
        </button>
      )}
    </div>
  )
}

function ConnectGmail({
  sender,
  busy,
  error,
  run,
  close,
}: {
  sender: string
  busy: boolean
  error: string
  run: Execute
  close: () => void
}) {
  const [user, setUser] = useState(sender)
  const password = useRef<HTMLInputElement>(null)
  async function connect() {
    const field = password.current
    if (!field || busy) return
    const key = field.value
    field.value = ''
    const result = await run({ action: 'connect', confirm: true, user: user.trim(), password: key })
    if (result?.mail.temporary) close()
  }
  return (
    <Modal title="Conectar Gmail" close={close}>
      <div className="rfq-form">
        <p>
          Para enviar con tu aprobación y buscar respuestas en los hilos de Onda, usá una{' '}
          <External href="https://myaccount.google.com/apppasswords">
            contraseña de aplicación de Google
          </External>{' '}
          de 16 letras. No ingreses tu contraseña habitual.
        </p>
        <label>
          Cuenta de Gmail
          <input type="email" value={user} onChange={(e) => setUser(e.target.value)} disabled={busy} />
        </label>
        <label>
          Contraseña de aplicación
          <input type="password" ref={password} maxLength={24} autoComplete="off" disabled={busy} />
        </label>
        <p>
          Onda la conserva en la memoria del servidor local hasta que desconectes la cuenta o apagues el
          servidor. Se verifican SMTP e IMAP sin enviar mensajes. Si tu cuenta no admite este acceso, podés
          seguir con Gmail manual.
        </p>
        {error && (
          <p className="warn" role="alert">
            {error}
          </p>
        )}
        <div className="rfq-actions">
          <button className="button" disabled={busy} onClick={close}>
            Cancelar
          </button>
          <button
            className="primary"
            disabled={busy || !singleAddress(user.trim())}
            onClick={() => void connect()}
          >
            {busy ? 'Verificando…' : 'Verificar y conectar'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
