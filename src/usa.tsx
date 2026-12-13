import { Loading } from './loading.tsx'
import { marketEntry, merchantPath } from './markets.ts'
import { api as ondaRequest } from './api.ts'
import { Suppliers, SupplySummary, useSupply } from './suppliers.tsx'
import { adopt } from './supply.ts'
import type { ReactNode } from 'react'
import { Launch, Photo } from './launch.tsx'
import { Clapperboard } from 'lucide-react'
import { ShiftPanel } from './shift.tsx'
import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Radar,
  Folder,
  Layers,
  RefreshCw,
  Download,
  ChevronDown,
  ArrowRight,
  Bookmark,
  Users,
  Lightbulb,
  ReceiptText,
  FlaskConical,
  TriangleAlert,
  Link2,
  Clock3,
  Rss,
  Search,
  SlidersHorizontal,
  Globe2,
  ScanSearch,
  Code2,
  Package,
  Handshake,
  ChartNoAxesCombined,
  MapPin,
  Store,
} from 'lucide-react'
import { useLocal } from './local.ts'
import { hosted } from './hosted.ts'
import { prepareBusiness, showDate, type Project } from './engine.ts'
import type { Opportunity, ResearchRun, ResearchState, SourceReport, Signal } from './research.ts'
import { reportMarkdown } from './report.ts'
import { Picture, External, Modal, BookmarkButton, download } from './ui.tsx'
import { Workspace } from './workspace.tsx'
import './usa.css'

const nav = [
  ['Radar', Radar],
  ['Campañas', Clapperboard],
  ['Proyectos', Folder],
  ['Integraciones', Layers],
] as const
type Page = (typeof nav)[number][0]
const historyDate = (date: string) =>
  new Date(date).toLocaleString('es-AR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const asPrice = (x: number) => 'USD ' + x.toLocaleString('es-AR', { maximumFractionDigits: 2 })
const signalCount = (n: number) => n + (n === 1 ? ' señal' : ' señales')
const count = (sources: SourceReport[]) => sources.reduce((n, s) => n + s.count, 0)
const signals = (items: Signal[]) => [...new Set(items.map((e) => e.source))].join(' · ')

function useResearch() {
  const [state, setState] = useState<ResearchState>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const latest = useRef(0)
  async function load(id = '', run = false) {
    const version = ++latest.current
    setError('')
    setBusy(true)
    try {
      if (run) {
        const reply = await ondaRequest('/api/research', {
          method: 'POST',
          headers: { 'x-onda-research': '1' },
        })
        if (!reply.ok) throw Error()
      }
      const res = await ondaRequest('/api/research' + (id ? '?run=' + encodeURIComponent(id) : ''))
      if (!res.ok) throw Error()
      const data = await res.json()
      if (version === latest.current) setState(data)
    } catch {
      if (version === latest.current)
        setError(hosted ? 'No se pudo cargar el informe.' : 'No se pudo consultar el servidor local.')
    } finally {
      if (version === latest.current) setBusy(false)
    }
  }
  useEffect(() => {
    void load()
  }, [])
  useEffect(() => {
    if (!state?.running || error || busy) return
    const timer = setTimeout(() => void load(), 2300)
    return () => clearTimeout(timer)
  }, [state, error, busy])
  return { state, error, busy, load }
}

function Evidence({ idea: o }: { idea: Opportunity }) {
  return (
    <>
      <p>{o.rationale}</p>
      {o.evidence.map((e) => (
        <div className="us-reference" key={e.id}>
          <small>
            {e.source} · {e.channel} · {e.date ? showDate(e.date) : 'Filtro del último mes, sin fecha exacta'}
          </small>
          <External href={e.url}>{e.title}</External>
          <small>
            {[
              e.region && 'Región ' + e.region,
              e.views !== undefined && e.views.toLocaleString('es-AR') + ' vistas',
              e.likes !== undefined &&
                e.likes.toLocaleString('es-AR') + (e.source === 'Reddit' ? ' votos' : ' me gusta'),
              e.comments !== undefined && e.comments.toLocaleString('es-AR') + ' comentarios',
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </div>
      ))}
      {o.comparison && (
        <div className="us-comparison">
          <small>Comparación en EE. UU. · Revisión manual · {showDate(o.comparison.date)}</small>
          <p>{o.comparison.note}</p>
          <External href={o.comparison.url}>{o.comparison.name}</External>
        </div>
      )}
      <small>
        Una publicación puede venir de otro país. El interés online y las ventas en Estados Unidos se validan
        por separado.
      </small>
    </>
  )
}
function Detail({
  idea: o,
  exists,
  suppliers,
  launch,
  campaign,
  saved,
  toggle,
}: {
  idea: Opportunity
  exists: boolean
  suppliers: ReactNode
  launch: () => void
  campaign: () => void
  saved: boolean
  toggle: () => void
}) {
  const [section, setSection] = useState(0)
  return (
    <article className="card us-detail">
      <div className="us-heading">
        <div className="idea-thumb">
          <Photo o={o} />
        </div>
        <div>
          <small>
            {o.sector} · {o.kind}
          </small>
          <h2>{o.title}</h2>
        </div>
        <BookmarkButton saved={saved} act={toggle} name={o.title} />
      </div>
      <div className="switches tabs">
        {['Idea', 'Evidencia', 'Prueba'].map((name, i) => (
          <button key={name} aria-pressed={section === i} onClick={() => setSection(i)}>
            {name}
            {i === 1 && <span className="badge">{o.evidence.length}</span>}
          </button>
        ))}
      </div>
      <div className="us-content">
        {section === 0 ? (
          <div className="pitch">
            <p className="offer">{o.offer}</p>
            <div>
              <h3>
                <Users size={17} />
                Quién paga
              </h3>
              <p>{o.customer}</p>
            </div>
            <div>
              <h3>
                <Lightbulb size={17} />
                Problema
              </h3>
              <p>{o.problem}</p>
            </div>
            <div>
              <h3>
                <ReceiptText size={17} />
                Precio a probar <b>{asPrice(o.price)}</b>
              </h3>
              <p>{o.pricing}</p>
            </div>
            <button className="us-cites" onClick={() => setSection(1)}>
              <Link2 size={15} />
              {signals(o.evidence)}
              <ArrowRight size={15} />
            </button>
          </div>
        ) : section === 1 ? (
          <Evidence idea={o} />
        ) : (
          <div className="pitch">
            <div>
              <h3>
                <FlaskConical size={17} />
                Experimento de 7 días
              </h3>
              <p>{o.pilot}</p>
            </div>
            <div>
              <h3>
                <TriangleAlert size={17} />
                Riesgo principal
              </h3>
              <p>{o.risk}</p>
            </div>
            <div>
              <h3>
                <ChartNoAxesCombined size={17} />
                Anuncio de prueba
              </h3>
              <p lang="en">“{o.hook}”</p>
            </div>
          </div>
        )}
        {suppliers}
        <div className="idea-actions">
          {o.kind === 'Producto' && (
            <a className="primary store-link" href={'/?sell=' + o.id}>
              <Store size={17} /> Ver en Shopify <ArrowRight size={17} />
            </a>
          )}
          <a className="button store-link" href={'/?pilot=' + encodeURIComponent(o.id)}>
            Simular lanzamiento <ArrowRight size={17} />
          </a>
          <button className="button" onClick={campaign}>
            Preparar campaña
          </button>
          <button className="button" onClick={launch}>
            {exists ? 'Abrir proyecto' : 'Crear proyecto'}
          </button>
        </div>
      </div>
    </article>
  )
}

function Coverage({ run }: { run: ResearchRun }) {
  const citations = run.ideas.flatMap((i) => i.evidence)
  const social = run.sources.filter((s) => s.channel === 'Monid')
  const media = run.sources.filter((s) => s.channel === 'RSS')
  const web = run.sources.filter((s) => s.channel === 'Web')
  const groups = [
    ...['TikTok', 'Reddit', 'YouTube'].map((name) => ({
      name: name + ' · Monid',
      items: social.filter((s) => s.name === name),
    })),
    { name: 'Medios · RSS', items: media },
    { name: 'Referencias web', items: web },
  ]
  return (
    <>
      <p>
        {run.signals} señales únicas. El agente analizó {run.candidates} y citó {citations.length} al generar
        las ideas. Abrí cada fuente para ver las consultas y los resultados.
      </p>
      {groups.map(({ name, items }) => (
        <details key={name}>
          <summary>
            {name}{' '}
            <small>
              {signalCount(count(items))}
              {items.some((i) => i.state !== 'ok') ? ' · Revisar' : ''}
            </small>
          </summary>
          {items.length ? (
            items.map((s, i) => (
              <div className="us-source" key={i}>
                <div>
                  {s.query || s.name}
                  <small>{s.reason || (s.state !== 'ok' ? 'No respondió' : '')}</small>
                </div>
                <b>{s.count}</b>
              </div>
            ))
          ) : (
            <p>Sin consultas en este informe.</p>
          )}
        </details>
      ))}
      {social
        .filter((s) => s.name === 'Presupuesto local')
        .map((s) => (
          <p key={s.name}>{s.reason}</p>
        ))}
      <p>
        Las búsquedas sociales en inglés pueden incluir resultados globales. Se incluyen publicaciones de
        hasta 45 días y búsquedas de Reddit del último mes. Las referencias web se seleccionaron manualmente y
        también vencen.
      </p>
      <p>
        El agente ordena por evidencia, problema, costo de prueba y viabilidad. Los precios son hipótesis.
        Cada ficha enlaza sus publicaciones originales.
      </p>
    </>
  )
}

function Integrations({ state, details }: { state?: ResearchState; details: () => void }) {
  const current = state?.current
  const social = current?.sources.filter((s) => s.channel === 'Monid') || []
  const rss = current?.sources.filter((s) => s.channel === 'RSS') || []
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Integraciones</h1>
          <p>
            {hosted
              ? 'Shopify y SideShift se conectan desde el navegador con acceso privado.'
              : 'Configuración local y cobertura del informe seleccionado.'}
          </p>
        </div>
      </div>
      {!hosted && <ShiftPanel />}
      <div className="connections">
        {hosted && (
          <div className="card pad">
            <Clapperboard />
            <h2>SideShift y anuncios</h2>
            <p>
              Guardá un borrador con su brief en SideShift. Podés simular los resultados de UGC y pauta sin
              enviar invitaciones ni pagar.
            </p>
            <a href="/?demo=campana">Preparar campaña</a>
          </div>
        )}
        <div className="card pad">
          <ScanSearch />
          <h2>Monid</h2>
          <p>
            {hosted
              ? 'Señales del informe guardado. Para investigar de nuevo hace falta conectar Monid en el servidor.'
              : state?.configured
                ? 'Clave configurada. Quedan hasta ' + state.remaining + ' búsquedas según el contador local.'
                : 'Agregá MONID_API_KEY al .env del servidor para consultar las tres redes.'}
          </p>
          {['TikTok', 'Reddit', 'YouTube'].map((name) => {
            const s = social.filter((x) => x.name === name)
            return (
              <div key={name} className="us-source">
                <b>{name}</b>
                <span>
                  {count(s)} señales · {s.filter((x) => x.state === 'ok').length}/
                  {s.filter((x) => x.query).length} consultas
                </span>
              </div>
            )
          })}
          {!hosted && (
            <>
              <p>
                Hasta 30 búsquedas gratuitas por informe, sin pasar a rutas pagas. El saldo real puede variar.
              </p>
              <External href="https://app.monid.ai/access/api-keys">Gestionar clave</External>
            </>
          )}
        </div>
        <div className="card pad">
          <Rss />
          <h2>Medios y referencias</h2>
          <p>
            Respondieron {rss.filter((s) => s.state === 'ok').length} de {rss.length} medios. Las referencias
            web son una selección adicional con fecha de publicación.
          </p>
          <p>
            Se excluyen duplicados y resultados de más de 45 días. Algunas publicaciones de Reddit solo
            indican la ventana mensual de búsqueda.
          </p>
          {current && (
            <button className="outline" onClick={details}>
              Ver fuentes
            </button>
          )}
        </div>
        <div className="card pad">
          <Globe2 />
          <h2>Generación con Codex</h2>
          {hosted ? (
            <p>
              Codex analizó las señales y propuso diez ideas de negocios para Estados Unidos. Podés explorar
              la evidencia original de cada idea desde el radar.
            </p>
          ) : (
            <>
              <p>
                El servidor usa tu sesión local de Codex CLI para planear consultas y proponer diez negocios
                en Estados Unidos. Consume cuota de tu plan.
              </p>
              <p>
                Se envían títulos, fragmentos públicos y métricas. Las claves de las integraciones quedan en
                el servidor.
              </p>
            </>
          )}
          <External href="https://developers.openai.com/codex/noninteractive/">
            Cómo funciona Codex CLI
          </External>
        </div>
        <div className="card pad">
          <Package />
          <h2>Shopify</h2>
          <p>
            {hosted
              ? 'Elegí un producto e ingresá con Shopify para revisar y crear un borrador con stock cero.'
              : (state?.shopify
                  ? 'Importación de ventas configurada.'
                  : 'Shopify está disponible desde las fichas de producto.') +
                ' En los proyectos de producto podés consultar ventas e inventario por SKU.'}
          </p>
        </div>
        <div className="card pad">
          <Layers />
          <h2>Demo de indumentaria</h2>
          <p>El ejemplo de Miami y Buenos Aires conserva su catálogo y proyectos por separado.</p>
          <a href="/?demo=playa">Abrir demo</a>
        </div>
      </div>
    </>
  )
}

const kindIcons = { Servicio: Handshake, Software: Code2, Producto: Package }
function App() {
  const { state, error, busy, load } = useResearch()
  const [saved, setSaved] = useLocal<Opportunity[]>('saved', [], 'onda-usa:')
  const [projects, setProjects] = useLocal<Project[]>('projects', [], 'onda-usa:')
  const [projectId, setProjectId] = useState('')
  const params = new URLSearchParams(location.search)
  const [page, setPage] = useState<Page>(
    params.has('campaign') || params.get('demo') === 'campana'
      ? 'Campañas'
      : params.has('shift')
        ? 'Integraciones'
        : 'Radar',
  )
  const [recentIdeas, cacheIdeas] = useLocal<Opportunity[]>('campaignIdeas', [], 'onda-usa:')
  const [campaignId, setCampaignId] = useState(params.get('campaign') || '')
  const [modal, setModal] = useState<'' | 'details' | 'sources'>('')
  const [picked, setPicked] = useState('')
  const [supplierId, setSupplierId] = useState(params.get('suppliers') || '')
  const [onlySaved, setOnlySaved] = useState(false)
  const [filter, setFilter] = useState('')
  const run = state?.current
  const rows = onlySaved ? saved : run?.ideas || []
  const shown = rows.filter((o) => !filter || o.kind === filter)
  const active = shown.find((o) => o.id === picked) ?? shown[0]
  const project = projects.find((p) => p.key === projectId)
  function toggle(o: Opportunity) {
    setSaved((old) => (old.some((i) => i.id === o.id) ? old.filter((i) => i.id !== o.id) : [o, ...old]))
  }
  const choices = Array.from(
    new Map(
      [
        ...(run?.ideas || []),
        ...recentIdeas.filter((idea) => !run?.ideas.some((i) => i.id === idea.id)),
        ...saved,
        ...projects.flatMap((p) => (p.idea.business ? [p.idea.business] : [])),
      ].map((o) => [o.id, o]),
    ).values(),
  )
  const campaignIdea = campaignId
    ? choices.find((o) => o.id === campaignId)
    : (choices.find((o) => o.en === 'Family Handoff Board') ?? choices[0])
  const supplierIdea = choices.find((o) => o.id === supplierId)
  const [resolvedId, resolved] = useState('')
  const missingId =
    supplierId && !supplierIdea ? supplierId : page === 'Campañas' && !campaignIdea ? campaignId : ''
  const firstLoad = !state && !error
  const waitingForIdea =
    firstLoad || (!!state && /^[a-f0-9]{12}$/.test(missingId) && resolvedId !== missingId)
  useEffect(() => {
    if (!state || !/^[a-f0-9]{12}$/.test(missingId)) return
    resolved('')
    const abort = new AbortController()
    void ondaRequest('/api/supply/' + missingId + '/idea', { signal: abort.signal })
      .then(async (res) => {
        if (!res.ok) return
        const item: Opportunity = await res.json()
        if (item.id === missingId && !abort.signal.aborted)
          cacheIdeas((old) => [item, ...old.filter((i) => i.id !== item.id)].slice(0, 30))
      })
      .catch(() => {})
      .finally(() => {
        if (!abort.signal.aborted) resolved(missingId)
      })
    return () => abort.abort()
  }, [missingId, !!state])
  const supplyTarget =
    supplierIdea?.id ??
    (page === 'Radar'
      ? active?.id
      : page === 'Campañas'
        ? campaignIdea?.id
        : page === 'Proyectos'
          ? project?.idea.id
          : '')
  const providers = useSupply(supplyTarget || '', !!supplyTarget && picked === supplyTarget)
  const existing = projects.find((p) => p.key === 'us-' + supplierId)
  function openSuppliers(o: Opportunity) {
    cacheIdeas((old) => [o, ...old.filter((x) => x.id !== o.id)].slice(0, 30))
    setSupplierId(o.id)
    setPicked(o.id)
    setModal('')
    history.replaceState(null, '', '/?suppliers=' + o.id)
    window.scrollTo(0, 0)
  }
  function openCampaign(id: string) {
    setSupplierId('')
    const idea = choices.find((i) => i.id === id)
    if (idea) cacheIdeas((old) => [idea, ...old.filter((x) => x.id !== id)].slice(0, 30))
    setCampaignId(id)
    setPicked(id)
    setModal('')
    setPage('Campañas')
    history.replaceState(null, '', '/?campaign=' + id)
    window.scrollTo(0, 0)
  }
  function switchView(next: Page, id = '') {
    setSupplierId('')
    if (next === 'Campañas' && campaignIdea) {
      openCampaign(campaignIdea.id)
      return
    }
    history.replaceState(null, '', next === 'Integraciones' ? '/?shift=panel' : '/?catalog=1')
    setPage(next)
    setModal('')
    setProjectId(id)
    window.scrollTo(0, 0)
  }
  function launch(o: Opportunity) {
    setPicked(o.id)
    const p = prepareBusiness(o)
    if (!projects.some((x) => x.key === p.key)) setProjects((old) => [p, ...old])
    switchView('Proyectos', p.key)
  }
  function refresh(id?: string) {
    setModal('')
    setPicked('')
    setOnlySaved(false)
    setFilter('')
    void load(id, !id)
  }
  const detail = active && (
    <Detail
      key={active.id}
      idea={active}
      saved={saved.some((o) => o.id === active.id)}
      exists={projects.some((p) => p.key === 'us-' + active.id)}
      suppliers={<SupplySummary o={active} state={providers.state} open={() => openSuppliers(active)} />}
      launch={() => launch(active)}
      campaign={() => openCampaign(active.id)}
      toggle={() => {
        if (onlySaved) setModal('')
        toggle(active)
      }}
    />
  )
  return (
    <>
      <header>
        <div className="wrap bar">
          <button className="brand" onClick={() => window.location.assign('/')}>
            <img src="/onda.svg" alt="" />
            Onda
          </button>
          <nav className="us-nav">
            {nav.map(([name, Icon]) => (
              <button
                key={name}
                onClick={() => switchView(name)}
                aria-current={name === page ? 'page' : undefined}
              >
                <Icon size={18} />
                {name}
                {name === 'Proyectos' && projects.length > 0 && (
                  <span className="badge">{projects.length}</span>
                )}
              </button>
            ))}
          </nav>
          <div className="account">
            <span className="city us-market">
              <MapPin size={16} />
              Estados Unidos · USD
            </span>
            {!hosted && <span className="avatar">M</span>}
          </div>
        </div>
      </header>
      <main className="wrap">
        <p className="storage-warning">El navegador no pudo guardar los cambios en este dispositivo.</p>
        {error && (
          <div role="alert" className="warn">
            {error} <button onClick={() => void load()}>Reconectar</button>
          </div>
        )}
        {supplierId ? (
          supplierIdea ? (
            <Suppliers
              key={supplierId}
              o={supplierIdea}
              {...providers}
              exists={!!existing}
              previous={existing?.comparison}
              locked={existing?.model.validated}
              back={() =>
                marketEntry(supplierId)
                  ? window.location.assign(merchantPath(supplierId))
                  : switchView(page, projectId)
              }
              campaign={() => openCampaign(supplierIdea.id)}
              apply={(v, a) => {
                const next = adopt(supplierIdea, v, a, existing)
                setProjects((old) => [next, ...old.filter((p) => p.key !== next.key)])
                switchView('Proyectos', next.key)
              }}
            />
          ) : waitingForIdea ? (
            <Loading variant="suppliers" />
          ) : (
            <div className="card empty">
              <h2>Esta idea no aparece en el informe actual</h2>
              <button className="button" onClick={() => switchView('Radar')}>
                Volver al radar
              </button>
            </div>
          )
        ) : (
          <>
            {page === 'Radar' && (
              <div className="usa">
                <a href="/">← Ver oportunidades con evidencia de precio</a>
                <p>
                  Ideas surgidas de redes sociales. Las imágenes son conceptuales y los precios están por
                  validar.
                </p>
                <div className="page-head">
                  <div>
                    <h1>Laboratorio de productos</h1>
                    <p>
                      {run ? (
                        <>
                          <b>
                            {run.ideas.length} ideas en {new Set(run.ideas.map((o) => o.sector)).size} rubros
                          </b>{' '}
                          · {run.signals} señales · {hosted && 'Informe del '}
                          {historyDate(run.createdAt)}
                        </>
                      ) : (
                        'Ideas para Estados Unidos a partir de búsquedas sociales y medios.'
                      )}
                    </p>
                  </div>
                  <div className="actions">
                    {run && (
                      <button className="status" onClick={() => setModal('sources')}>
                        <i
                          className={'dot' + (run.sources.some((s) => s.state !== 'ok') ? ' partial' : '')}
                        />
                        Ver fuentes <ChevronDown size={14} />
                      </button>
                    )}
                    {!hosted && (
                      <button
                        className="button"
                        title="Usa tu sesión de Codex y hasta 30 búsquedas gratuitas de Monid"
                        disabled={busy || !state || state.running}
                        onClick={() => refresh()}
                      >
                        <RefreshCw size={16} className={state?.running ? 'spin' : ''} />
                        {state?.running ? 'Investigando…' : run ? 'Investigar de nuevo' : 'Investigar'}
                      </button>
                    )}
                    <button
                      className="primary fast-demo"
                      onClick={() => window.location.assign('/?demo=completa')}
                    >
                      <Clapperboard size={16} />
                      Simulador
                    </button>
                  </div>
                </div>
                {state?.running && (
                  <div role="status" className="hint">
                    {state.stage || 'Iniciando el análisis…'} · Puede tardar varios minutos.
                  </div>
                )}
                {state?.error && (
                  <div role="alert" className="warn">
                    {state.error}
                  </div>
                )}
                {!hosted && state && (!state.configured || !state.remaining) && (
                  <div className="hint">
                    {state.configured
                      ? 'Se alcanzó el límite local de Monid.'
                      : 'Falta configurar la clave de Monid.'}{' '}
                    La próxima investigación podrá consultar medios y referencias web.{' '}
                    <button onClick={() => switchView('Integraciones')}>Ver integraciones</button>
                  </div>
                )}
                {firstLoad || (!run && !onlySaved && state?.running && !state.error) ? (
                  <Loading variant="ranking" label={state?.stage || 'Cargando el informe'} />
                ) : run || saved.length ? (
                  <div className="grid">
                    <section className="card listing">
                      <div className="tools">
                        <div className="switches">
                          <button
                            aria-pressed={!onlySaved}
                            onClick={() => {
                              setOnlySaved(false)
                              setFilter('')
                            }}
                          >
                            <Radar size={17} />
                            Top 10
                          </button>
                          <button
                            aria-pressed={onlySaved}
                            onClick={() => {
                              setOnlySaved(true)
                              setFilter('')
                            }}
                          >
                            <Bookmark size={16} />
                            Guardadas {saved.length > 0 && <span className="badge">{saved.length}</span>}
                          </button>
                        </div>
                        <div className="actions compact">
                          <label className="select outline">
                            <SlidersHorizontal size={15} />
                            <span>{filter || 'Tipo'}</span>
                            <ChevronDown size={14} />
                            <select
                              aria-label="Tipo de negocio"
                              value={filter}
                              onChange={(e) => setFilter(e.target.value)}
                            >
                              <option value="">Todos los tipos</option>
                              {Object.keys(kindIcons).map((k) => (
                                <option key={k}>{k}</option>
                              ))}
                            </select>
                          </label>
                          {run && (
                            <button
                              className="icon"
                              title="Descargar informe"
                              aria-label="Descargar informe"
                              onClick={() =>
                                download(
                                  'Onda-USA-' + run.id + '.md',
                                  reportMarkdown(run),
                                  'text/markdown;charset=utf-8',
                                )
                              }
                            >
                              <Download size={18} />
                            </button>
                          )}
                        </div>
                      </div>
                      {shown.length > 0 ? (
                        <>
                          <div className="cols labels">
                            <span>#</span>
                            <span>Oportunidad</span>
                            <span>Tipo</span>
                            <span>Precio a probar</span>
                          </div>
                          {shown.map((o) => {
                            const Icon = kindIcons[o.kind]
                            return (
                              <div key={o.id} className={'entry' + (o.id === active?.id ? ' active' : '')}>
                                <button
                                  className="cols"
                                  aria-pressed={o.id === active?.id}
                                  onClick={() => {
                                    setPicked(o.id)
                                    if (matchMedia('(max-width: 860px)').matches) setModal('details')
                                  }}
                                >
                                  <span className="index">
                                    {String(rows.indexOf(o) + 1).padStart(2, '0')}
                                  </span>
                                  <span className="product">
                                    <span className="sector-art product-photo">
                                      <Photo o={o} />
                                    </span>
                                    <span>
                                      <strong>{o.title}</strong>
                                      <small>
                                        {o.sector}
                                        <span className="us-mobile-kind"> · {o.kind}</span>
                                      </small>
                                    </span>
                                  </span>
                                  <span className={'us-kind ' + o.kind}>
                                    <Icon size={14} />
                                    {o.kind}
                                  </span>
                                  <span className="us-price">{asPrice(o.price)}</span>
                                </button>
                                <BookmarkButton
                                  name={o.title}
                                  saved={saved.some((i) => i.id === o.id)}
                                  act={() => toggle(o)}
                                />
                              </div>
                            )
                          })}
                        </>
                      ) : (
                        <div className="empty">
                          <Search />
                          <h3>{filter ? 'No hay ideas de este tipo' : 'Todavía no guardaste ideas'}</h3>
                          <button
                            className="outline"
                            onClick={() => {
                              setFilter('')
                              setOnlySaved(false)
                            }}
                          >
                            Ver las diez ideas
                          </button>
                        </div>
                      )}
                      {run && !hosted && (
                        <div className="foot">
                          <label className="select">
                            <Clock3 size={15} />
                            {historyDate(run.createdAt)}
                            <ChevronDown size={14} />
                            <select
                              aria-label="Historial de informes"
                              value={run.id}
                              disabled={state.running || busy}
                              onChange={(e) => refresh(e.target.value)}
                            >
                              {state.history.map((h) => (
                                <option value={h.id} key={h.id}>
                                  {historyDate(h.createdAt)}
                                </option>
                              ))}
                            </select>
                          </label>
                          <small>{onlySaved ? 'Guardadas en este equipo' : 'Precios de prueba'}</small>
                        </div>
                      )}
                    </section>
                    <aside className="desktop-detail">{detail}</aside>
                  </div>
                ) : (
                  <div className="empty card">
                    <ScanSearch size={30} />
                    <h2>{state?.running ? 'Reuniendo señales' : 'Tu primer informe'}</h2>
                    <p>
                      El agente lee medios de Estados Unidos, formula búsquedas y contrasta las señales para
                      generar diez propuestas.
                    </p>
                  </div>
                )}
              </div>
            )}
            {page === 'Campañas' &&
              (campaignIdea ? (
                <Launch
                  key={campaignIdea.id + (params.get('creative') ?? '')}
                  o={campaignIdea}
                  choices={choices}
                  select={openCampaign}
                  suppliers={() => openSuppliers(campaignIdea)}
                  advanced={() => launch(campaignIdea)}
                  back={() => switchView('Radar')}
                />
              ) : waitingForIdea ? (
                <Loading variant="campaign" />
              ) : (
                <div className="empty">
                  <h2>
                    {campaignId
                      ? 'No pudimos encontrar esta idea'
                      : 'Investigá una idea en el radar para empezar'}
                  </h2>
                  <button className="button" onClick={() => switchView('Radar')}>
                    Volver al radar
                  </button>
                </div>
              ))}
            {page === 'Integraciones' &&
              (firstLoad ? (
                <Loading variant="rows" label="Cargando integraciones" />
              ) : (
                <Integrations state={state} details={() => setModal('sources')} />
              ))}
            {page === 'Proyectos' &&
              (project ? (
                <Workspace
                  key={project.key}
                  project={project}
                  onSuppliers={
                    project.idea.business ? () => openSuppliers(project.idea.business!) : undefined
                  }
                  onCampaign={project.idea.business ? () => openCampaign(project.idea.id) : undefined}
                  back={() => switchView('Proyectos')}
                  snapshot={{
                    feeds: [],
                    prices: {},
                    checked: '',
                    shopify: !!state?.shopify,
                    sideShift: !!state?.sideShift,
                  }}
                  save={(patch) =>
                    setProjects((old) =>
                      old.map((x) => (x.key === project.key ? { ...x, model: patch(x.model) } : x)),
                    )
                  }
                />
              ) : (
                <>
                  <div className="page-head">
                    <div>
                      <h1>Proyectos</h1>
                      <p>Planes guardados en este navegador. Todas las campañas son borradores.</p>
                    </div>
                    <a className="button store-link" href="/?tiendas=1">
                      <Store size={16} />
                      Mis tiendas
                    </a>
                  </div>
                  {projects.length ? (
                    <div className="project-list">
                      {projects.map((p) => (
                        <button key={p.key} className="card" onClick={() => switchView('Proyectos', p.key)}>
                          <Picture idea={p.idea} large />
                          <div className="pad">
                            <small>
                              {p.idea.category} · {p.idea.business?.kind}
                            </small>
                            <h2>{p.idea.title}</h2>
                            <p>{p.idea.summary}</p>
                            <b>
                              Abrir proyecto <ArrowRight size={16} />
                            </b>
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="card empty">
                      <Folder size={32} />
                      <h2>Elegí una idea del radar</h2>
                      <button className="primary" onClick={() => switchView('Radar')}>
                        Ver oportunidades
                      </button>
                    </div>
                  )}
                </>
              ))}
          </>
        )}
      </main>
      {modal === 'details' && detail && (
        <Modal title="Oportunidad" close={() => setModal('')}>
          {detail}
        </Modal>
      )}
      {modal === 'sources' && run && (
        <Modal title="Fuentes del informe" close={() => setModal('')}>
          <Coverage run={run} />
        </Modal>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
