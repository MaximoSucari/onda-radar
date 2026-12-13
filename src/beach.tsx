import { api as ondaRequest } from './api.ts'
import { useState, useEffect, useRef, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Compass,
  Folder,
  Layers,
  Link2,
  MapPin,
  Plus,
  Radar,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
  Rss,
  Database,
  ShoppingBag,
  Megaphone,
  Info,
  ChartNoAxesCombined,
} from 'lucide-react'

import { markets, type Evidence, type Market, type Snapshot } from './catalog.ts'
import {
  rank,
  money,
  prepare,
  projectKey,
  showDate,
  normalize,
  financials,
  type Project,
  type Ranked,
} from './engine.ts'
import { Picture, BookmarkButton, Modal, External, Sources } from './ui.tsx'
import { Comparison } from './comparison.tsx'
import { Workspace } from './workspace.tsx'
import { hosted } from './hosted.ts'

const nav = [
  ['Radar', Radar],
  ['Proyectos', Folder],
  ['Integraciones', Layers],
] as const
type View = (typeof nav)[number][0]
import { useLocal } from './local.ts'
const time = (when: string) =>
  new Date(when).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
function App() {
  const [market, setMarket] = useLocal<Market>('market', 'us')
  const [saved, setSaved] = useLocal<string[]>('saved', [])
  const [projects, setProjects] = useLocal<Project[]>('projects', [])
  const [manual, setManual] = useLocal<Evidence[]>('manual', [])
  const [view, setView] = useState<View>('Radar')
  const [projectId, setProjectId] = useState('')
  const [selected, setSelected] = useState('')
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [busy, setBusy] = useState(!hosted)
  const [error, setError] = useState(false)
  const [notice, setNotice] = useState('')
  const [dialog, setDialog] = useState<'' | 'signals' | 'scoring' | 'add' | 'details' | 'compare'>('')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState(false)
  const [filter, setFilter] = useState<'top' | 'saved' | 'all'>('top')
  const pending = useRef(false)
  const previous = useRef<string[]>([])
  const rows = rank(market, snapshot, manual)
  const project = projects.find((p) => p.key === projectId)
  const shown = (
    filter === 'saved'
      ? rows.filter((r) => saved.includes(r.idea.id))
      : filter === 'top'
        ? rows.slice(0, 10)
        : rows
  ).filter(
    ({ idea }) =>
      (!category || idea.category === category) &&
      normalize(idea.title + ' ' + idea.origin).includes(normalize(query.trim())),
  )
  const active = shown.find((r) => r.idea.id === selected) ?? shown[0]
  const feeds = snapshot?.feeds.filter((f) => f.state === 'ok') || []
  const switchView = (v: View) => {
    setView(v)
    setProjectId('')
    setDialog('')
    window.scrollTo(0, 0)
  }
  const toggleBookmark = (id: string) =>
    setSaved((s) => (s.includes(id) ? s.filter((i) => i !== id) : [...s, id]))
  const refresh = async (mode: 'initial' | 'user' | 'timer') => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    try {
      const res = await ondaRequest('/api/radar')
      if (!res.ok) throw new Error()
      const s: Snapshot = await res.json()
      const articles = rank('us', s).flatMap((r) =>
        r.evidence.filter((e) => e.from === 'rss').map((i) => i.url),
      )
      const fresh = new Set(articles.filter((i) => !previous.current.includes(i))).size
      previous.current = articles
      setSnapshot(s)
      setError(false)
      if (mode === 'user' || (mode === 'timer' && fresh))
        setNotice(
          !s.feeds.some((f) => f.state === 'ok')
            ? 'No respondieron los feeds. Revisá las fuentes.'
            : fresh
              ? fresh + ' señales nuevas en el radar'
              : 'Lectura completada. Sin señales nuevas.',
        )
    } catch {
      setError(true)
    } finally {
      setBusy(false)
      pending.current = false
    }
  }
  useEffect(() => {
    if (hosted) return
    void refresh('initial')
    const timer = setInterval(() => void refresh('timer'), 15 * 60000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(''), 4500)
      return () => clearTimeout(timer)
    }
  }, [notice])
  function open(p: Project) {
    switchView('Proyectos')
    setProjectId(p.key)
  }
  function launch(row: Ranked) {
    const p = projects.find((x) => x.key === projectKey(row.idea, market))
    if (p) return open(p)
    const created = prepare(row, market)
    setProjects([created, ...projects])
    open(created)
  }
  function changeMarket(value: Market) {
    setMarket(value)
    setSelected('')
    setFilter('top')
    setQuery('')
    setCategory('')
    switchView('Radar')
  }
  function addSignal(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const url = new URL(String(data.get('url')))
    const item: Evidence = {
      title: String(data.get('text')).trim(),
      url: url.href,
      source: url.hostname.replace(/^www\./, ''),
      date: String(data.get('date')),
      from: 'manual',
    }
    setManual([item, ...manual.filter((i) => i.url !== item.url)])
    const hits = rank(market, snapshot, [item]).filter((r) => r.evidence.some((i) => i.url === item.url))
    setNotice(
      hits.length
        ? hits.length + ' ideas relacionadas con tu señal'
        : 'Señal guardada. Ninguna regla coincide por ahora.',
    )
    if (hits.length) {
      setSelected(hits[0].idea.id)
      setFilter('all')
      setQuery('')
      setCategory('')
    }
    switchView('Radar')
  }
  const mobile = () => window.matchMedia('(max-width: 860px)').matches
  const detail = active && (
    <Detail
      row={active}
      market={market}
      bookmark={saved.includes(active.idea.id)}
      toggle={() => toggleBookmark(active.idea.id)}
      launch={() => launch(active)}
      exists={projects.some((p) => p.key === projectKey(active.idea, market))}
      score={() => setDialog('scoring')}
      compare={() => setDialog('compare')}
    />
  )
  return (
    <>
      <header>
        <div className="wrap bar">
          <button className="brand" onClick={() => switchView('Radar')}>
            <img src="/onda.svg" alt="" />
            Onda
          </button>
          <nav>
            {nav.map(([title, Icon]) => (
              <button
                key={title}
                aria-current={view === title ? 'page' : undefined}
                onClick={() => switchView(title)}
              >
                <Icon size={18} />
                {title}
                {title === 'Proyectos' && projects.length > 0 ? (
                  <span className="badge">{projects.length}</span>
                ) : null}
              </button>
            ))}
          </nav>
          <div className="account">
            <label className="select city">
              <MapPin size={17} />
              {markets[project?.market || market].city}
              <ChevronDown size={14} />
              <select
                aria-label="Mercado de destino"
                value={project?.market || market}
                onChange={(e) => changeMarket(e.target.value as Market)}
              >
                <option value="us">Miami · USD</option>
                <option value="ar">Buenos Aires · ARS</option>
              </select>
            </label>
            {hosted ? (
              <a className="link" href="/">
                Radar de EE. UU.
              </a>
            ) : (
              <span className="avatar" title="Espacio local de Max">
                M
              </span>
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        {error && (
          <div role="alert" className="warn">
            No se pudo actualizar el radar.{' '}
            {snapshot
              ? 'Se conserva la última consulta.'
              : 'Se muestran las referencias editoriales y los precios guardados.'}
          </div>
        )}
        {view === 'Radar' && (
          <>
            <div className="page-head">
              <div>
                <h1>Radar de oportunidades</h1>
                <p>
                  {hosted && 'Simulación · '}Ideas de negocio para <b>{markets[market].city}</b> a partir de
                  tendencias globales.
                </p>
              </div>
              <div className="actions">
                <button className="status" onClick={() => setDialog('signals')}>
                  <i className={feeds.length ? 'dot' : 'dot idle'} />
                  {hosted ? 'Mis señales' : busy ? 'Consultando…' : feeds.length + ' fuentes'}
                  <ChevronDown size={14} />
                </button>
                {!hosted && (
                  <button className="button" onClick={() => void refresh('user')} disabled={busy}>
                    <RefreshCw size={16} className={busy ? 'spin' : ''} />
                    Actualizar
                  </button>
                )}
              </div>
            </div>
            <div className="grid">
              <section className="card listing">
                <div className="tools">
                  {search ? (
                    <div className="query">
                      <Search size={18} />
                      <input
                        autoFocus
                        aria-label="Buscar ideas"
                        placeholder="Buscar idea u origen"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setSearch(false)
                            setQuery('')
                          }
                        }}
                      />
                      <button
                        className="icon"
                        aria-label="Cerrar búsqueda"
                        onClick={() => {
                          setSearch(false)
                          setQuery('')
                        }}
                      >
                        <X size={18} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="switches">
                        <button aria-pressed={filter === 'top'} onClick={() => setFilter('top')}>
                          Top 10
                        </button>
                        <button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
                          Todas
                        </button>
                        <button aria-pressed={filter === 'saved'} onClick={() => setFilter('saved')}>
                          <Bookmark size={15} />
                          Guardadas
                        </button>
                      </div>
                      <div className="actions compact">
                        <button
                          className="icon"
                          title="Buscar"
                          aria-label="Buscar"
                          onClick={() => setSearch(true)}
                        >
                          <Search size={18} />
                        </button>
                        <label className={'select outline ' + (category ? 'filtered' : '')}>
                          <SlidersHorizontal size={15} />
                          <span>{category || 'Filtros'}</span>
                          <select
                            aria-label="Filtrar por categoría"
                            value={category}
                            onChange={(e) => setCategory(e.target.value)}
                          >
                            <option value="">Todas las categorías</option>
                            <option>Bikinis</option>
                            <option>Accesorios</option>
                            <option>Indumentaria</option>
                          </select>
                        </label>
                      </div>
                    </>
                  )}
                </div>
                {category && (
                  <button className="reset" onClick={() => setCategory('')}>
                    {category} <X size={14} />
                  </button>
                )}
                <div className="cols labels">
                  <span>#</span>
                  <span>Oportunidad</span>
                  <span>Origen</span>
                  <button onClick={() => setDialog('scoring')}>
                    Prioridad <CircleHelp size={13} />
                  </button>
                </div>
                {shown.map((row) => {
                  const { idea, score } = row
                  return (
                    <div key={idea.id} className={'entry ' + (idea.id === active?.idea.id ? 'active' : '')}>
                      <button
                        className="cols"
                        aria-pressed={idea.id === active?.idea.id}
                        onClick={() => {
                          setSelected(idea.id)
                          if (mobile()) setDialog('details')
                        }}
                      >
                        <span className="index">{String(rows.indexOf(row) + 1).padStart(2, '0')}</span>
                        <span className="product">
                          <Picture idea={idea} />
                          <span>
                            <strong>{idea.title}</strong>
                            <small>
                              {idea.category}
                              {idea.generated && <em>Nueva</em>}
                            </small>
                          </span>
                        </span>
                        <span className="origin">
                          <span>{idea.flag}</span>
                          {idea.origin}
                        </span>
                        <span className={'rating ' + (score >= 75 ? 'high' : score >= 50 ? 'mid' : 'low')}>
                          <b>{score}</b>
                          <span className="meter">
                            {[0, 1, 2, 3, 4].map((n) => (
                              <i key={n} style={{ opacity: score >= n * 20 + 10 ? 1 : 0.18 }} />
                            ))}
                          </span>
                        </span>
                      </button>
                      <BookmarkButton
                        name={idea.title}
                        saved={saved.includes(idea.id)}
                        act={() => toggleBookmark(idea.id)}
                      />
                    </div>
                  )
                })}
                {!shown.length && (
                  <div className="empty">
                    <Bookmark />
                    <h3>{filter === 'saved' ? 'Sin ideas guardadas' : 'Sin coincidencias'}</h3>
                    <p>Probá otra categoría o volvé a todas las ideas.</p>
                    <button
                      className="button"
                      onClick={() => {
                        setQuery('')
                        setCategory('')
                        setFilter('all')
                        setSearch(false)
                      }}
                    >
                      Ver todas
                    </button>
                  </div>
                )}
                <div className="foot">
                  <small>Moda de playa · {markets[market].code}</small>
                  <button onClick={() => setDialog('add')}>
                    <Plus size={15} />
                    Agregar señal
                  </button>
                </div>
              </section>
              <aside className="desktop-detail">{detail}</aside>
            </div>
          </>
        )}
        {view === 'Integraciones' && (
          <Integrations
            snapshot={snapshot}
            signals={() => setDialog('signals')}
            add={() => setDialog('add')}
          />
        )}
        {view === 'Proyectos' &&
          (project ? (
            <Workspace
              key={project.key}
              project={project}
              back={() => switchView('Proyectos')}
              snapshot={snapshot}
              save={(patch) =>
                setProjects((ps) =>
                  ps.map((p) => (p.key === project.key ? { ...p, model: patch(p.model) } : p)),
                )
              }
            />
          ) : (
            <>
              <div className="page-head">
                <div>
                  <h1>Proyectos</h1>
                  <p>Planes y simulaciones guardados en este navegador.</p>
                </div>
                <button className="primary" onClick={() => switchView('Radar')}>
                  <Plus size={18} />
                  Explorar ideas
                </button>
              </div>
              {!projects.length ? (
                <section className="card empty">
                  <Compass size={32} />
                  <h2>Elegí una idea en el radar</h2>
                  <p>Prepará costos, proveedores y piezas de campaña para tu primer lanzamiento.</p>
                  <button className="button" onClick={() => switchView('Radar')}>
                    Ir al radar <ArrowRight size={17} />
                  </button>
                </section>
              ) : (
                <div className="project-list">
                  {projects.map((p) => (
                    <button key={p.key} className="card" onClick={() => open(p)}>
                      <Picture idea={p.idea} large />
                      <div className="pad">
                        <small>
                          {markets[p.market].city} · {markets[p.market].code}
                        </small>
                        <h2>{p.idea.title}</h2>
                        <p>{p.supply.name}</p>
                        <b>
                          Abrir proyecto <ArrowRight size={16} />
                        </b>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          ))}
      </main>
      {dialog === 'details' && active && (
        <Modal title="Oportunidad" close={() => setDialog('')}>
          {detail}
        </Modal>
      )}
      {dialog === 'compare' && active && (
        <Modal title="Comparar mercados" close={() => setDialog(mobile() ? 'details' : '')}>
          <Comparison row={active} snapshot={snapshot} projects={projects} />
        </Modal>
      )}
      {dialog === 'scoring' && (
        <Modal title="Cómo se calcula la prioridad" close={() => setDialog('')}>
          <p>
            Ordena qué idea investigar primero. El máximo es 100. La puntuación no estima ventas ni
            probabilidad de éxito.
          </p>
          {active && (
            <>
              <h3>{active.idea.title}</h3>
              {Object.entries(active.parts).map(([name, value]) => (
                <div className="stat" key={name}>
                  {name}
                  <strong>+{value}</strong>
                </div>
              ))}
            </>
          )}
          <p>
            Hasta 30 puntos por tres fuentes distintas, 20 por antigüedad de la última señal, 10 si el origen
            está fuera del país, 30 por una base con precio y disponibilidad y 10 por coincidencia reciente en
            los feeds.
          </p>
          <p>
            La ciudad o país de origen indica dónde se observó una referencia. La compatibilidad cultural y la
            demanda local quedan por probar.
          </p>
        </Modal>
      )}
      {dialog === 'signals' && (
        <Modal title="Fuentes del radar" close={() => setDialog('')}>
          <p>
            {hosted
              ? 'Esta demo usa referencias guardadas. Podés agregar una señal y explorar qué ideas se relacionan con tu descripción.'
              : (snapshot ? 'Última lectura a las ' + time(snapshot.checked) + '. ' : '') +
                'El radar revisa los feeds cada 15 minutos mientras esté abierto. Cruza titulares y etiquetas con patrones de moda de playa.'}
          </p>
          <button className="button" onClick={() => setDialog('add')}>
            <Plus size={16} />
            Agregar señal
          </button>
          {manual.map((e) => (
            <div className="line" key={e.url}>
              <External href={e.url}>{e.title}</External>
              <button
                className="icon"
                aria-label="Quitar señal"
                onClick={() => setManual(manual.filter((i) => i !== e))}
              >
                <X size={15} />
              </button>
            </div>
          ))}
          {!hosted && <h3>Últimas consultas</h3>}
          {snapshot?.feeds.map((f) => (
            <details key={f.name}>
              <summary>
                {f.name}{' '}
                <small>
                  {f.state === 'ok'
                    ? f.items.length + ' resultados'
                    : f.state === 'error'
                      ? 'Sin respuesta'
                      : 'Falta token'}
                </small>
              </summary>
              <External href={f.url}>Abrir fuente</External>
              {f.items.map((i, k) => (
                <p key={k}>
                  <External href={i.url}>{i.title}</External> <small>{showDate(i.date)}</small>
                </p>
              ))}
            </details>
          ))}
          {!hosted && (
            <p>
              Google Trends cubre búsquedas generales por región. La lista completa incluye términos sin
              relación con la colección.
            </p>
          )}
        </Modal>
      )}
      {dialog === 'add' && (
        <Modal title="Agregar señal" close={() => setDialog('')}>
          <p>
            Registrá un enlace público de TikTok, Reddit u otra fuente. La app usa tu descripción y no
            descarga el contenido.
          </p>
          <form onSubmit={addSignal}>
            <label>
              Enlace público
              <input
                name="url"
                required
                type="url"
                pattern="https://.+"
                maxLength={1500}
                placeholder="https://…"
              />
            </label>
            <label>
              Qué observaste
              <input
                name="text"
                required
                pattern=".*\S.*"
                maxLength={240}
                placeholder="Ej. Bikini a rayas en un video de Río"
              />
            </label>
            <label>
              Fecha de publicación
              <input
                type="date"
                required
                name="date"
                max={new Date().toISOString().slice(0, 10)}
                defaultValue={new Date().toISOString().slice(0, 10)}
              />
            </label>
            <button className="primary">
              Agregar al radar <Plus size={16} />
            </button>
          </form>
        </Modal>
      )}
      {notice && (
        <div className="toast" role="status">
          <Check size={16} />
          {notice}
        </div>
      )}
      <div className="storage-warning">
        El navegador no pudo guardar los cambios. Descargá el plan antes de cerrar.
      </div>
    </>
  )
}

function Detail({
  row,
  market,
  bookmark,
  toggle,
  launch,
  exists,
  score,
  compare,
}: {
  row: Ranked
  market: Market
  bookmark: boolean
  toggle: () => void
  launch: () => void
  exists: boolean
  score: () => void
  compare: () => void
}) {
  const { idea, evidence, supply } = row
  const draft = prepare(row, market)
  const f = financials(draft.model, supply)
  const cash = (v: number) => money(v, market)
  const [expand, setExpand] = useState(false)
  useEffect(() => setExpand(false), [idea.id])
  return (
    <article className="card detail">
      <div className="cover">
        <Picture large idea={idea} />
        <span className="photo-label">{idea.category}</span>
        <BookmarkButton saved={bookmark} name={idea.title} act={toggle} />
        <span className="caption">Imagen conceptual</span>
      </div>
      <div className="pad">
        <div className="route">
          <span>
            {idea.flag} {idea.origin}
          </span>
          <ArrowRight size={14} />
          <span>
            {markets[market].flag} {markets[market].city}
          </span>
        </div>
        <h2>{idea.title}</h2>
        <p>{idea.summary}</p>
        <div className="numbers">
          <div>
            <small>Costo base</small>
            <b>{f.valid ? cash(draft.model.cost) : 'A cotizar'}</b>
          </div>
          <div>
            <small>Precio de prueba</small>
            <b>{cash(draft.model.price)}</b>
          </div>
          <div>
            <small>Margen estimado</small>
            <b className={f.valid && f.profit > 0 ? 'green' : ''}>
              {f.valid ? Math.round(f.margin) + '%' : '—'}
            </b>
          </div>
        </div>
        <div className="line mini">
          <small className="note">
            {markets[market].code} ·{' '}
            {f.valid ? (supply.live ? 'Catálogo' : 'Referencia') + ' y gastos simulados' : 'Falta cotización'}
          </small>
          <button className="link" onClick={compare}>
            Comparar mercados
          </button>
        </div>
        <button className="primary wide" onClick={launch}>
          {exists ? 'Abrir proyecto' : 'Preparar lanzamiento'}
          <ArrowRight size={18} />
        </button>
        <div className="evidence">
          <div className="line">
            <h3>
              <ChartNoAxesCombined size={18} />
              Señales de mercado
            </h3>
            <button className="link" onClick={score}>
              Ver puntaje
            </button>
          </div>
          <Sources items={expand ? evidence : evidence.slice(0, 2)} />
          {evidence.length > 2 && (
            <button className="link" onClick={() => setExpand(!expand)}>
              {expand ? 'Mostrar menos' : 'Ver las ' + evidence.length + ' señales'}
              <ChevronDown size={14} />
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

function Integrations({
  snapshot,
  signals,
  add,
}: {
  snapshot?: Snapshot
  signals: () => void
  add: () => void
}) {
  const [data, setData] = useState<{ id: string; name: string; status: string }[]>()
  const [state, setState] = useState('')
  async function query() {
    setState('Consultando…')
    try {
      const res = await ondaRequest('/api/sideshift')
      if (!res.ok) throw new Error()
      const d = await res.json()
      setData(d.campaigns)
      setState(d.campaigns.length ? '' : 'Sin campañas disponibles.')
    } catch {
      setState('No se pudo leer la cuenta. Revisá el permiso campaigns:read.')
    }
  }
  const n = Object.keys(snapshot?.prices || {}).length
  if (hosted)
    return (
      <>
        <div className="page-head">
          <div>
            <h1>Integraciones</h1>
            <p>Demo de indumentaria · Tus simulaciones quedan en este navegador.</p>
          </div>
        </div>
        <section className="connections">
          <div className="card pad">
            <Rss />
            <h2>Señales de mercado</h2>
            <p>Compará referencias guardadas o sumá un enlace con tu descripción.</p>
            <button className="button" onClick={signals}>
              Mis señales
            </button>
          </div>
          <div className="card pad">
            <ShoppingBag />
            <h2>Shopify y SideShift</h2>
            <p>Podés descargar un CSV y preparar un brief. Para conectar cuentas se necesita el servidor.</p>
            <a href="/?demo=completa">Probar una campaña y una compra simulada</a>
          </div>
        </section>
      </>
    )
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Integraciones</h1>
          <p>Consultas de solo lectura. Las claves se configuran en el servidor local.</p>
        </div>
      </div>
      <section className="connections">
        <div className="card pad">
          <Rss />
          <h2>Google Trends y medios</h2>
          <p>
            Florida, CABA, estado de Río de Janeiro, TN Estilo, ELLE Brasil y CLAUDIA. Mercado Libre Argentina
            requiere MELI_ACCESS_TOKEN.
          </p>
          <button className="button" onClick={signals}>
            Ver resultados <ChevronRight size={15} />
          </button>
        </div>
        <div className="card pad">
          <Database />
          <h2>Catálogos</h2>
          <p>
            {n} precios en la última lectura de Printful para EE. UU., Praga y Proverbio para Argentina. Se
            actualizan cada 15 minutos. Las referencias guardadas se indican por separado.
          </p>
          <External href="https://developers.printful.com/docs/">API de Printful</External>
        </div>
        <div className="card pad">
          <ShoppingBag />
          <h2>Shopify</h2>
          <p>
            {snapshot?.shopify
              ? 'Configuración detectada. Consultá un SKU en la pestaña Stock de tu proyecto.'
              : 'Configurá SHOPIFY_STORE y SHOPIFY_ADMIN_TOKEN para consultar stock y cuatro semanas de ventas por SKU.'}
          </p>
          <External href="https://shopify.dev/docs/api/admin-graphql/latest">Admin GraphQL</External>
        </div>
        <div className="card pad">
          <Megaphone />
          <h2>SideShift</h2>
          <p>
            Lectura de hasta 25 campañas con SIDESHIFT_API_KEY y permiso campaigns:read. Los planes de campaña
            se quedan en este navegador.
          </p>
          {snapshot?.sideShift ? (
            <button className="button" onClick={query}>
              Consultar campañas
            </button>
          ) : (
            <External href="https://docs.sideshift.app/self-use">Configurar clave de prueba</External>
          )}
          {state && <p>{state}</p>}
          {data?.map((c) => (
            <div className="stat" key={c.id}>
              {c.name}
              <small>{c.status}</small>
            </div>
          ))}
        </div>
        <div className="card pad">
          <Link2 />
          <h2>TikTok y Reddit</h2>
          <p>
            Registro manual de enlaces y observaciones. La lectura automática con fines comerciales requiere
            permisos específicos de cada plataforma.
          </p>
          <button className="button" onClick={add}>
            Agregar señal <Plus size={15} />
          </button>
        </div>
        <div className="card pad">
          <Info />
          <h2>Instagram y TikTok Ads</h2>
          <p>
            El proyecto arma textos y parámetros de atribución para revisar. Pauta, publicaciones, pagos y
            mensajes están desactivados.
          </p>
          <External href="https://business-auth.facebook.com/business/tools/ads-mcp-server">
            Meta Ads MCP
          </External>{' '}
          ·{' '}
          <External href="https://ads.tiktok.com/resources/help/article/about-tiktok-for-business-mcp-server?lang=en">
            TikTok MCP
          </External>
        </div>
      </section>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
