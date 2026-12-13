import { Loading } from './loading.tsx'
import { marketEntry } from './markets.ts'
import { useEffect, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  ChevronDown,
  Clapperboard,
  Clipboard,
  Download,
  ExternalLink,
  FileText,
  Film,
  Camera as Instagram,
  LockKeyhole,
  Music2,
  PenLine,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Store,
  Users,
  Video,
  SquarePlay as Youtube,
} from 'lucide-react'
import {
  campaignStorage,
  campaignKey,
  angles,
  asMarkdown,
  campaign,
  conceptUrl,
  currentBrief,
  day,
  marketBackdrop,
  marketPhoto,
  marketTile,
  networks,
  photoIndex,
  suggestions,
  type Settings,
} from './campaign.ts'
import { type Angle, type Brief, suggestBrief } from './brief.ts'
import { useLocal } from './local.ts'
import { enterStore } from './commerce.ts'
import { type Opportunity } from './research.ts'
import { Modal, download, Sector } from './ui.tsx'
import { showDate } from './engine.ts'
import { useConnection, shift } from './shift.tsx'
import { hosted, showMode, demoPath } from './hosted.ts'
import { readBrowserDraft, saveBrowserDraft } from './shift-proof.tsx'
import './launch.css'

type Review = {
  ticket: string
  payload: { name: string; requirements: { contentGuidelines: string } }
  company: string
}
type Receipt = {
  id: string
  name: string
  company: string
  status: string
  verified: boolean
  briefVerified: boolean
  hasBrief?: boolean
  reused: boolean
}
type RecordOfDraft = { fingerprint: string; result: Receipt }

const icons = { tiktok: Music2, instagram: Instagram, youtube: Youtube }
const variants = [Film, Sparkles, SlidersHorizontal]
const names = ['Apertura', 'Uso', 'Resultado']
export function Photo({
  o,
  detail = false,
}: {
  o: Pick<Opportunity, 'id' | 'en' | 'title' | 'sector'>
  detail?: boolean
}) {
  const original = marketEntry(o.id)
  const [failed, setFailed] = useState('')
  if (original && failed !== original.id)
    return (
      <img
        src={conceptUrl(original.slug, detail)}
        onError={() => setFailed(original.id)}
        alt={original.title + ' · Ilustración conceptual'}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }}
      />
    )
  const frame = marketPhoto(o.en, detail)
  if (frame) {
    const sheet = marketTile * 3
    const offset = (n: number) => (n * 100) / (sheet - frame.width) + '%'
    const zoom = (sheet * 100) / frame.width + '%'
    return (
      <span
        className={detail ? 'market-photo market-detail' : 'market-photo'}
        role="img"
        aria-label={o.title + (detail ? ' · Detalle del concepto' : ' · Imagen conceptual')}
        style={{
          backgroundColor: marketBackdrop(o.en),
          backgroundSize: zoom + ' ' + zoom,
          backgroundPosition: offset(frame.left) + ' ' + offset(frame.top),
        }}
      />
    )
  }
  if (o.en === 'Family Handoff Board' && failed !== o.id)
    return (
      <img
        src="/relay-life.png"
        onError={() => setFailed(o.id)}
        alt=""
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
      />
    )
  const n = photoIndex.indexOf(o.en)
  if (n < 0)
    return (
      <div className="mock-fallback">
        <Sector sector={o.sector} />
      </div>
    )
  return (
    <div aria-hidden="true" className="idea-image">
      <div style={{ backgroundPosition: (n % 5) * 25 + '% ' + (n < 5 ? 0 : 100) + '%' }} />
    </div>
  )
}
function EditBrief({
  value,
  close,
  save,
  original,
}: {
  value: Brief
  close: () => void
  save: (b: Brief) => void
  original: Brief
}) {
  const [form, set] = useState(value)
  const fields = ['name', 'description', 'audience', 'hook', 'cta'] as const
  const titles = {
    name: 'Nombre',
    description: 'Concepto',
    audience: 'Audiencia',
    hook: 'Frase de apertura',
    cta: 'Cierre',
  }
  const ok = [...fields.map((k) => form[k]), ...form.shots].every((x) => x.trim().length > 0)
  return (
    <Modal title="Editar guion" close={close}>
      <form
        className="script-edit"
        onSubmit={(e) => {
          e.preventDefault()
          if (ok) save(form)
        }}
      >
        {fields.slice(0, 4).map((k) => (
          <label key={k}>
            {titles[k]}
            {k === 'name' ? (
              <input
                required
                maxLength={100}
                value={form.name}
                onChange={(e) => set({ ...form, name: e.target.value })}
              />
            ) : (
              <textarea
                lang="en"
                rows={2}
                required
                maxLength={320}
                value={form[k]}
                onChange={(e) => set({ ...form, [k]: e.target.value })}
              />
            )}
          </label>
        ))}
        {form.shots.map((s, i) => (
          <label key={i}>
            Toma {i + 1}
            <textarea
              lang="en"
              required
              maxLength={250}
              rows={2}
              value={s}
              onChange={(e) => {
                const shots = [...form.shots] as Brief['shots']
                shots[i] = e.target.value
                set({ ...form, shots })
              }}
            />
          </label>
        ))}
        <label>
          Cierre
          <textarea
            lang="en"
            required
            maxLength={200}
            rows={2}
            value={form.cta}
            onChange={(e) => set({ ...form, cta: e.target.value })}
          />
        </label>
        <div className="line">
          <button type="button" className="outline" onClick={() => set(original)}>
            Usar sugerencias
          </button>
          <button className="primary" disabled={!ok}>
            Guardar guion
          </button>
        </div>
      </form>
    </Modal>
  )
}

// Render only the headings generated by campaign(). Creator copy remains plain text.
function ScriptText({ content }: { content: string }) {
  return (
    <div className="brief-copy" lang="en" tabIndex={0}>
      {content.split('\n\n').map((part, i) => {
        const header = /^\*\*(Audience|Format|Opening line|Shot list|Closing line|Review)\*\*\n/.exec(part)
        return (
          <div key={i}>
            {header && <b>{header[1]}</b>}
            {part.slice(header?.[0].length ?? 0)}
          </div>
        )
      })}
    </div>
  )
}

function Result({ receipt: r, review }: { receipt: Receipt; review: () => void }) {
  return (
    <div className={'draft-result ' + (r.verified ? 'verified' : '')} role="status">
      <strong>
        {r.verified ? (
          <>
            <ShieldCheck size={17} />
            Borrador verificado en Kora Creators
          </>
        ) : r.status === 'Sin informar' ? (
          'Sin confirmar en SideShift'
        ) : (
          'Estado en SideShift · ' + r.status
        )}
      </strong>
      <p>
        {r.briefVerified
          ? 'Guion verificado. '
          : r.hasBrief
            ? 'El brief guardado tiene otra versión. '
            : 'Revisá el guion en SideShift. '}
        {r.verified
          ? 'Sin publicar ni invitar creadores.'
          : 'Comprobá el estado en tu cuenta antes de seguir.'}
      </p>
      <div className="line">
        <button onClick={review}>Ver borrador</button>
        <a
          href={'https://app.sideshift.app/campaigns/' + encodeURIComponent(r.id)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Abrir en SideShift <ExternalLink size={14} />
        </a>
      </div>
    </div>
  )
}

export function Launch({
  o,
  back,
  suppliers,
  advanced,
  select,
  choices,
}: {
  o: Opportunity
  back: () => void
  suppliers: () => void
  advanced: () => void
  select: (id: string) => void
  choices: Opportunity[]
}) {
  const variant = new URLSearchParams(location.search).get('creative')
  const [saved, set] = useLocal<Settings>(campaignKey(o.id, variant), suggestions(), campaignStorage)
  return (
    <CampaignStudio o={o} saved={saved} set={set} variant={variant}>
      <div className="launch-nav">
        <button className="return" onClick={back}>
          <ArrowLeft size={16} />
          Radar
        </button>
        <ChevronRight size={14} />
        <label className="select">
          {o.title} <ChevronDown size={14} />
          <select value={o.id} aria-label="Cambiar idea" onChange={(e) => select(e.target.value)}>
            {choices.map((c) => (
              <option value={c.id} key={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
        <button className="outline" onClick={suppliers}>
          Proveedores
        </button>
        <button className="outline" onClick={advanced}>
          <SlidersHorizontal size={15} />
          Costos y operación
        </button>
      </div>
    </CampaignStudio>
  )
}

type Flow = {
  brand: string
  action: string
  busy: boolean
  error: string
  next: () => void
  back: () => void
}

export function CampaignStudio({
  o,
  saved,
  set,
  children,
  variant,
  flow,
}: {
  o: Opportunity
  saved: Settings
  set: (next: Settings) => void
  children?: ReactNode
  variant?: string | null
  flow?: Flow
}) {
  const [localBrief, showLocal] = useState(false)
  const [draft, storeDraft] = useState(() => readBrowserDraft(o.id, variant))
  const [receipt, remember] = useState<RecordOfDraft | null>(null)
  const [checking, checkingNow] = useState(false)
  const [edit, setEdit] = useState(false)
  const [review, setReview] = useState<Review>()
  const [error, setError] = useState('')
  const [busy, wait] = useState(false)
  const [copied, setCopied] = useState(false)
  const simulation = hosted && (!!flow || showMode)
  const { connection, connect, disconnect, error: linkError, loading } = useConnection(!simulation)
  const [selected, setSelected] = useState(0)
  const now = day(new Date(), 0)
  const s = saved.startsAt < now ? { ...saved, startsAt: day(new Date(), 1) } : saved
  const b = currentBrief(o, s)
  const request = campaign(o, s)
  const fingerprint = JSON.stringify(request)
  const current = receipt?.fingerprint === fingerprint ? receipt.result : null
  const total = s.creators * s.fee
  const draftReady = hosted && draft?.text === asMarkdown(o, s)
  const saveInBrowser = () => {
    try {
      const result = saveBrowserDraft(o, s, variant)
      localStorage.setItem(campaignStorage + campaignKey(o.id, variant), JSON.stringify(s))
      storeDraft(result)
      setError('')
    } catch {
      setError('No se pudo guardar el borrador en este navegador. Podés descargar el brief.')
    }
  }
  const downloadBrief = () => download('Onda-' + o.id + '.md', asMarkdown(o, s), 'text/markdown')
  const status = draftReady
    ? 'Guardado en este navegador · Sin enviar'
    : draft
      ? 'Cambios sin guardar'
      : showMode
        ? 'Guion listo para revisión · Sin publicar, invitar ni pagar.'
        : 'Guardá el guion, los canales y el presupuesto de prueba en este navegador.'
  const browserAction = (
    <button
      className={flow ? 'outline' : 'primary wide'}
      onClick={() => (draftReady ? showLocal(true) : saveInBrowser())}
    >
      {draftReady ? <FileText size={16} /> : <LockKeyhole size={16} />}
      {draftReady
        ? 'Ver borrador'
        : draft
          ? 'Actualizar borrador'
          : showMode
            ? 'Simular borrador en SideShift'
            : 'Guardar borrador local'}
    </button>
  )
  const cuts = [0, Math.round(s.duration * 0.2), Math.round(s.duration * 0.7), s.duration]
  // A receipt on the server is the only link to an existing campaign.
  // Re-opening a demo only reads, even after clearing browser storage.
  useEffect(() => {
    if (simulation || !connection?.connected) return
    let active = true
    checkingNow(true)
    shift<Partial<Receipt>>('check?idea=' + o.id, JSON.parse(fingerprint))
      .then((data) => {
        if (active && data.id) remember({ fingerprint, result: data as Receipt })
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
      .finally(() => {
        if (active) checkingNow(false)
      })
    return () => {
      active = false
    }
  }, [connection?.connected, fingerprint])
  function patch(x: Partial<Settings>) {
    set({ ...s, ...x })
    setError('')
    setCopied(false)
  }
  async function preview() {
    wait(true)
    setError('')
    try {
      setReview(await shift<Review>('preview?idea=' + o.id, request))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      wait(false)
    }
  }
  async function create() {
    if (!review || busy) return
    wait(true)
    setError('')
    try {
      const result = await shift<Receipt>('draft', { ticket: review.ticket, confirm: 'draft' })
      remember({ fingerprint, result })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setReview(undefined)
      wait(false)
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(request.brief)
      setCopied(true)
    } catch {
      if (hosted) downloadBrief()
      else download('brief.md', asMarkdown(o, s), 'text/markdown')
    }
  }
  const options = Object.keys(networks) as (keyof typeof networks)[]
  const fields = Object.keys(angles) as Angle[]
  const displayError =
    error ||
    linkError ||
    (hosted && !connection?.connected && new URLSearchParams(location.search).get('shift') === 'failed'
      ? 'No pudimos vincular la campaña. Elegí Kora Creators al iniciar sesión.'
      : '')
  return (
    <div className={flow ? 'launch ugc-studio' : 'launch'}>
      {children}
      <div className="launch-title">
        <div>
          <h1>{flow ? 'Campaña UGC para ' + flow.brand : 'Campaña de creadores'}</h1>
          {!flow && <p>{o.en} · Estados Unidos · Inglés</p>}
        </div>
        <div className="launch-files">
          <button className="button" onClick={downloadBrief}>
            <Download size={16} />
            Descargar brief
          </button>
          {flow ? (
            <button className="outline" onClick={() => showLocal(true)}>
              <FileText size={16} />
              Ver brief
            </button>
          ) : (
            <button
              className="button"
              onClick={() =>
                showMode
                  ? location.assign(demoPath(o.id))
                  : hosted && o.kind === 'Producto'
                    ? location.assign('/?sell=' + o.id)
                    : enterStore(o.id, undefined, true, variant)
              }
            >
              <Store size={16} />
              Crear tienda
            </button>
          )}
        </div>
      </div>
      <div className="launch-grid">
        <section className="card setup">
          <div className="line">
            <h2>{flow && <span className="ugc-num">1</span>}Plan de campaña</h2>
            <span className="auto">
              <Sparkles size={14} />
              Sugerido por Onda
            </span>
          </div>
          <div className="setting">
            <h3>¿Dónde se va a ver?</h3>
            <div className="options">
              {options.map((p) => {
                const Icon = icons[p],
                  on = s.platforms.includes(p)
                return (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={on}
                    disabled={on && s.platforms.length === 1}
                    onClick={() =>
                      patch({ platforms: options.filter((x) => (x === p ? !on : s.platforms.includes(x))) })
                    }
                  >
                    <Icon size={17} />
                    {networks[p]}
                    {on && <Check size={15} />}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="setting">
            <h3>¿Qué queremos mostrar?</h3>
            <div className="options">
              {fields.map((a, i) => {
                const Icon = variants[i]
                return (
                  <button
                    key={a}
                    aria-pressed={s.angle === a}
                    onClick={() => {
                      patch({ angle: a })
                      setSelected(0)
                    }}
                  >
                    <Icon size={16} />
                    {angles[a]}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="setting">
            <div className="line">
              <h3>Presupuesto de producción</h3>
              <small>Simulación</small>
            </div>
            <div className="options budget">
              {[1, 2, 5].map((n) => (
                <button aria-pressed={s.creators === n} key={n} onClick={() => patch({ creators: n })}>
                  <b>USD {n * s.fee}</b>
                  <span>
                    {n} {n === 1 ? 'creador' : 'creadores'}
                  </span>
                </button>
              ))}
            </div>
            <p className="production">
              <Video size={16} />
              {s.creators} {s.creators === 1 ? 'video' : 'videos'} de {s.duration} s · USD {s.fee} por pieza ·{' '}
              {s.days} días
            </p>
          </div>
          <details className="custom">
            <summary>Personalizar fechas, duración y tarifa</summary>
            <div className="settings-more">
              <label>
                Inicio
                <input
                  type="date"
                  value={s.startsAt}
                  min={now}
                  max="2100-01-01"
                  onChange={(e) => {
                    if (e.target.value && e.target.validity.valid) patch({ startsAt: e.target.value })
                  }}
                />
              </label>
              <label>
                Plazo
                <select
                  value={s.days}
                  onChange={(e) => patch({ days: Number(e.target.value) as Settings['days'] })}
                >
                  {[7, 14, 30].map((n) => (
                    <option value={n} key={n}>
                      {n} días
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Duración
                <select
                  value={s.duration}
                  onChange={(e) => patch({ duration: Number(e.target.value) as Settings['duration'] })}
                >
                  {[15, 30, 45].map((n) => (
                    <option value={n} key={n}>
                      {n} segundos
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Por video
                <select value={s.fee} onChange={(e) => patch({ fee: Number(e.target.value) })}>
                  {[50, 100, 150, 250, 500].map((n) => (
                    <option value={n} key={n}>
                      USD {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button className="outline" onClick={() => patch({ ...suggestions(), edits: s.edits })}>
              <RefreshCw size={14} />
              Restaurar plan sugerido
            </button>
          </details>
          {flow && (
            <div className="ugc-audience">
              <h3>
                <Users size={16} />
                Audiencia · EE. UU.
              </h3>
              <p lang="en">{b.audience}</p>
            </div>
          )}
          {!flow && simulation && (
            <div className="save-zone">
              <div className="line">
                <strong>
                  <LockKeyhole size={15} />
                  Borrador de Onda
                </strong>
              </div>
              <small role="status">{status}</small>
              {browserAction}
              {displayError && (
                <div className="warn" role="alert">
                  {displayError}
                </div>
              )}
            </div>
          )}
          {!flow && !simulation && (
            <div className="save-zone">
              <div className="line">
                <strong>
                  <LockKeyhole size={15} />
                  SideShift
                </strong>
                <small>
                  {connection?.connected ? 'Kora Creators' : loading ? 'Verificando…' : 'Borrador local'}
                </small>
              </div>
              {(checking || loading) && <Loading variant="card" label="Comprobando SideShift…" />}
              {current ? (
                <Result receipt={current} review={() => void preview()} />
              ) : (
                <>
                  <button
                    className="primary wide"
                    disabled={busy || loading || checking}
                    onClick={() => (connection?.writable ? void preview() : void connect(o.id))}
                  >
                    {loading || checking
                      ? 'Verificando cuenta…'
                      : busy
                        ? 'Preparando…'
                        : connection?.writable
                          ? 'Revisar borrador'
                          : 'Conectar SideShift'}{' '}
                    <ArrowRight size={17} />
                  </button>
                  <small>Se guarda en privado. Sin publicar, invitar ni pagar.</small>
                </>
              )}
              {hosted && !simulation && connection?.connected && (
                <button
                  className="outline"
                  disabled={busy}
                  onClick={() => {
                    remember(null)
                    void disconnect()
                  }}
                >
                  Cerrar sesión de SideShift
                </button>
              )}
              {displayError && (
                <div className="warn" role="alert">
                  {displayError}
                </div>
              )}
            </div>
          )}
        </section>
        <section className="card story">
          <div className="line">
            <h2>{flow && <span className="ugc-num">2</span>}Guion del video</h2>
            <div className="script-actions">
              <button className="outline" onClick={() => setEdit(true)}>
                <PenLine size={14} />
                Editar
              </button>
              <button className="outline" onClick={() => void copy()}>
                <Clipboard size={14} />
                {copied ? 'Copiado' : 'Copiar'}
              </button>
            </div>
          </div>
          <div className="story-grid">
            <div className="portrait">
              <Photo o={o} detail={selected === 1} />
              <div className="story-cover">
                <div className="scene-ticks">
                  {b.shots.map((_, i) => (
                    <i key={i} className={selected >= i ? 'filled' : ''} />
                  ))}
                </div>
                <span>
                  <Clapperboard size={14} />
                  Toma {selected + 1} de 3
                </span>
                <strong lang="en">{selected === 0 ? b.hook : selected === 1 ? o.en : b.cta}</strong>
                <small>Imagen conceptual · 9:16</small>
              </div>
            </div>
            <div className="shots">
              <small>
                {flow ? 'RITMO SUGERIDO' : 'SECUENCIA'} · {s.duration} S
              </small>
              {b.shots.map((line, i) => (
                <button key={i} onClick={() => setSelected(i)} aria-pressed={selected === i}>
                  <b>
                    <span>{i + 1}</span>
                    {names[i]}
                    {flow && (
                      <small>
                        {cuts[i]}–{cuts[i + 1]} s
                      </small>
                    )}
                  </b>
                  <span lang="en">{line}</span>
                </button>
              ))}
            </div>
          </div>
          {!flow && (
            <div className="who">
              <h3>
                <Users size={16} />
                Audiencia
              </h3>
              <p lang="en">{b.audience}</p>
            </div>
          )}
          <div className="who">
            <h3>
              <FileText size={16} />
              Cierre
            </h3>
            <p lang="en">“{b.cta}”</p>
          </div>
        </section>
      </div>
      {flow && (
        <>
          {hosted ? (
            <section className="ugc-review card">
              <div className="ugc-destination">
                <h2>
                  <span className="ugc-num">3</span>
                  {showMode ? 'SideShift · Brief simulado' : 'Borrador de Onda'}
                </h2>
                <p role="status">{status}</p>
                {showMode && ['2b2c18e1b4da', '1e58236c11a2', '8bad003c3674'].includes(o.id) && (
                  <small>
                    Registro del 13 dic 2026 · SideShift confirmó un borrador con brief para este producto.
                    Los cambios de la demo se guardan solo acá.
                  </small>
                )}
              </div>
              <div className="ugc-actions">
                {browserAction}
                {!showMode && (
                  <a
                    className="button"
                    href={'/?campaign=' + o.id + (variant ? '&creative=' + encodeURIComponent(variant) : '')}
                  >
                    Abrir en SideShift con Onda <ExternalLink size={14} />
                  </a>
                )}
              </div>
            </section>
          ) : (
            <section
              className={
                'ugc-review card' + (current?.verified && current.briefVerified ? ' ugc-verified' : '')
              }
            >
              <div className="ugc-destination">
                <h2>
                  <span className="ugc-num">3</span>SideShift{connection?.connected && ' · Kora Creators'}
                </h2>
                <p role="status">
                  {current?.verified && current.briefVerified ? (
                    <>
                      <ShieldCheck size={16} /> Borrador y guion verificados · Sin publicar
                    </>
                  ) : current ? (
                    'Revisá el estado y el guion en SideShift.'
                  ) : checking || loading ? (
                    'Buscando si este borrador ya existe…'
                  ) : connection?.writable ? (
                    'Creá un borrador privado con el guion, las fechas y los canales.'
                  ) : (
                    'Brief local listo. Podés seguir sin conectar una cuenta.'
                  )}
                </p>
              </div>
              <div className="ugc-actions">
                {current ? (
                  <>
                    <button className="outline" disabled={busy || checking} onClick={() => void preview()}>
                      Ver borrador
                    </button>
                    <a
                      className="button"
                      href={'https://app.sideshift.app/campaigns/' + encodeURIComponent(current.id)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Abrir en SideShift <ExternalLink size={14} />
                    </a>
                  </>
                ) : (
                  <button
                    className="outline"
                    disabled={loading || busy || checking}
                    onClick={() => (connection?.writable ? void preview() : void connect(o.id))}
                  >
                    <LockKeyhole size={15} />
                    {busy ? 'Preparando…' : connection?.writable ? 'Revisar borrador' : 'Conectar SideShift'}
                  </button>
                )}
              </div>
            </section>
          )}
          {(displayError || flow.error) && (
            <div className="warn" role="alert">
              {displayError || flow.error}
            </div>
          )}
          <div className="pf-bottom ugc-footer">
            <div>
              <button
                className="outline"
                disabled={flow.busy || busy}
                aria-label="Volver a tienda"
                onClick={flow.back}
              >
                <ArrowLeft size={17} />
              </button>
              <small>Sin publicaciones, contrataciones ni gasto real.</small>
              <button className="primary" disabled={flow.busy || busy} onClick={flow.next}>
                {flow.busy ? 'Preparando…' : flow.action}
                <ArrowRight size={17} />
              </button>
            </div>
          </div>
        </>
      )}
      {localBrief && (
        <Modal title="Brief para creadores" close={() => showLocal(false)}>
          <div className="confirmation">
            <div className="secure">
              <FileText size={17} />
              {draftReady ? 'Borrador en este navegador' : 'Vista previa local'} · Sin enviar
            </div>
            <h3>{request.name}</h3>
            <p>
              {s.platforms.map((p) => networks[p]).join(' y ')} · {showDate(request.startsAt)} al{' '}
              {showDate(request.endsAt)} · 1 video por creador
            </p>
            <ScriptText content={request.brief} />
            <p>
              En Onda simulamos {s.creators} × USD {s.fee} = USD {total}.{' '}
              {hosted
                ? 'Sin contrataciones, publicaciones ni gasto real.'
                : 'El presupuesto y la cantidad de creadores no se transfieren a SideShift.'}
            </p>
            <div className="line">
              <button className="button" onClick={() => showLocal(false)}>
                Volver
              </button>
              <button className="primary" onClick={downloadBrief}>
                <Download size={15} />
                Descargar brief
              </button>
            </div>
          </div>
        </Modal>
      )}
      {edit && (
        <EditBrief
          value={b}
          original={suggestBrief(o, s.angle)}
          close={() => setEdit(false)}
          save={(v) => {
            patch({ edits: { ...s.edits, [s.angle]: v } })
            setEdit(false)
          }}
        />
      )}
      {!simulation && review && (
        <Modal
          title={current ? 'Borrador de SideShift' : 'Revisar borrador'}
          close={() => {
            if (!busy) setReview(undefined)
          }}
        >
          <div className="confirmation">
            <div className="secure">
              <ShieldCheck size={18} /> {review.company} ·{' '}
              {current && !current.verified ? 'Revisar en SideShift' : 'Privado · Sin publicar'}
            </div>
            <h3>{review.payload.name}</h3>
            <p>
              {s.platforms.map((p) => networks[p]).join(' y ')} · {showDate(request.startsAt)} al{' '}
              {showDate(request.endsAt)} · 1 video por creador
            </p>
            <ScriptText content={review.payload.requirements.contentGuidelines} />
            <p>
              {current
                ? current.briefVerified
                  ? 'Este guion coincide con el brief de SideShift.'
                  : 'Esta es la propuesta de Onda. Revisá el brief existente en SideShift.'
                : 'SideShift recibirá este guion, el nombre, las fechas y los requisitos.'}{' '}
              La producción de {s.creators} × USD {s.fee} = USD {total} se simula en Onda. Sin invitaciones ni
              pagos.
            </p>
            <details>
              <summary>Ver datos exactos de la API</summary>
              <pre>{JSON.stringify(review.payload, null, 2)}</pre>
            </details>
            <div className="line">
              <button className="button" disabled={busy} onClick={() => setReview(undefined)}>
                Volver
              </button>
              {current ? (
                <a
                  className="open-saved"
                  href={'https://app.sideshift.app/campaigns/' + encodeURIComponent(current.id)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Abrir en SideShift <ExternalLink size={15} />
                </a>
              ) : (
                <button className="primary" disabled={busy} onClick={() => void create()}>
                  <LockKeyhole size={15} />
                  {busy ? 'Verificando…' : 'Guardar borrador privado'}
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
