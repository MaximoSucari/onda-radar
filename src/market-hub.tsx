import { MarketPhoto } from './market-photo.tsx'
import { Loading } from './loading.tsx'
import { Discovery } from './discovery.tsx'
import { Photo as ProductPhotoView } from './launch.tsx'
import checksAtBuild from '../data/market-checks.json' with { type: 'json' }
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  ArrowUpRight,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ShoppingBag,
  Globe2,
  RefreshCw,
  CheckCircle2,
  ShieldCheck,
  Store,
  ExternalLink,
} from 'lucide-react'
import {
  ranked,
  priceOrigin,
  referencePrice,
  rateDate,
  rateUrl,
  collected,
  marketEntry,
  toIdea,
  merchantPath,
  type Entry,
  type CheckIndex,
} from './markets.ts'
import { hosted, showMode, demoPath } from './hosted.ts'
import { api } from './api.ts'
import { storeCopy } from './store-copy.ts'
import { ShopExport } from './shop-export.tsx'
import { Modal, External } from './ui.tsx'
import type { SupplyState } from './supply.ts'
import type { ShopifyLive } from '../server/shopify-draft.ts'
import type { Opportunity } from './research.ts'
import './market-hub.css'

const params = new URLSearchParams(location.search)
const deployed = 'https://onda-radar.vercel.app'
const urlFromConfig = import.meta.env.VITE_PUBLIC_RELAY_URL || ''
const publicProduct = /^https:\/\/[a-z0-9-]+\.myshopify\.com\/products\/the-handoff-board$/.test(
  urlFromConfig,
)
  ? urlFromConfig
  : ''
const money = (n: number) => 'USD ' + n.toLocaleString('es-AR', { maximumFractionDigits: 2 })
const date = (d: string) =>
  new Date(d.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
const external = (url: string) => new URL(url).hostname.replace('www.', '')
const label = (item: Entry) => (item.kind === 'sales' ? 'compras' : 'apoyos')
const checkKey = 'onda:markets:' + collected
function lastChecks(): CheckIndex {
  try {
    const saved = JSON.parse(sessionStorage.getItem(checkKey) || 'null')
    if (
      saved &&
      typeof saved === 'object' &&
      Object.values(saved).every(
        (r: any) =>
          r &&
          ['ok', 'changed', 'unavailable'].includes(r.status) &&
          Number.isFinite(Date.parse(r.checkedAt)),
      )
    )
      return saved
  } catch {}
  return checksAtBuild as CheckIndex
}
function Top({ id }: { id: string }) {
  return (
    <div className="mk-nav">
      <div className="mk-wrap">
        <a className="mk-logo" href="/">
          <img src="/onda.svg" alt="" />
          Onda
        </a>
        <nav>
          <a href="/" aria-current={!params.has('sell') ? 'page' : undefined}>
            Oportunidades
          </a>
          {!showMode && <a href="/?catalog=1">Laboratorio</a>}
          <a href={showMode ? demoPath(id) + '&step=ugc' : '/?campaign=' + id}>Campañas</a>
        </nav>
        {!showMode && publicProduct && (
          <a className="mk-published" href={publicProduct} target="_blank" rel="noreferrer">
            Ver Shopify <ArrowUpRight size={15} />
          </a>
        )}
        <a className="mk-shop" href={showMode ? demoPath(id) : merchantPath(id)}>
          <ShoppingBag size={17} /> {showMode ? 'Iniciar demo' : 'Mi tienda'}
        </a>
      </div>
    </div>
  )
}
function EvidenceCard({ c, status }: { c: Entry; status?: CheckIndex[string] }) {
  const [more, setMore] = useState(false)
  return (
    <article className="mk-card">
      <div className="mk-cover">
        <MarketPhoto item={c} fetchPriority="high" />
        {c.slug === 'fan-bag' && <MarketPhoto item={c} detail alt={c.title + ' en uso'} />}
        <span>Imágenes conceptuales · IA</span>
      </div>
      <div className="mk-body">
        <div className="mk-route">
          {c.market} <ArrowRight size={15} /> {c.destination}
        </div>
        <div className="mk-heading">
          <h2>{c.title}</h2>
          <a className="mk-cta" href={showMode ? demoPath(c.id) : merchantPath(c.id)}>
            {showMode ? 'Iniciar demo' : 'Preparar producto'} <ArrowRight size={17} />
          </a>
        </div>
        <p>{c.problem}</p>
        <div className="mk-proof">
          <strong>{c.business}</strong>
          <p>{c.product}</p>
          <div className="mk-nums">
            <span>
              <b>{priceOrigin(c)}</b>Precio en origen
            </span>
            <span>
              <b>{c.buyers}</b>
              {c.kind === 'sales' ? 'Compras' : 'Apoyos'} a ese precio
            </span>
          </div>
          <small>{c.unit}</small>
          <button onClick={() => setMore(true)}>
            Ver evidencia <ArrowUpRight size={16} />
          </button>
        </div>
        <h3>Cómo probarlo en {c.destination}</h3>
        <p>{c.transfer}</p>
        {!showMode && (
          <a className="mk-secondary" href={'/?campaign=' + c.id}>
            Preparar campaña UGC <ArrowRight size={15} />
          </a>
        )}

        <details>
          <summary>Qué falta validar</summary>
          <p>{c.risk}</p>
        </details>
      </div>
      {more && (
        <Modal title="Evidencia en origen" close={() => setMore(false)}>
          <div className="mk-sources">
            <h3>
              {c.business} · {c.origin}
              {c.origin !== c.country && ', ' + c.country}
            </h3>
            <p>{c.product}</p>
            <div className="mk-proof">
              <b>
                {c.buyers} {label(c)} de {priceOrigin(c)}
              </b>
              <p>{c.unit}</p>
              <small>
                {c.market} · {date(c.date)}
              </small>
            </div>
            <p>{c.quote}</p>
            <External href={c.url}>Abrir fuente en {external(c.url)}</External>
            {status && (
              <small>
                {status.status === 'ok'
                  ? 'Importe y cantidad verificados'
                  : 'No se pudo revalidar automáticamente. Revisá la fuente original.'}{' '}
                · {date(status.checkedAt)}
              </small>
            )}
            <p>
              El conteo corresponde a esta opción de la campaña. No confirma pagos liquidados, entregas ni
              compradores únicos. El mercado es el de la campaña. No conocemos el domicilio de cada
              participante.
            </p>
            <p>
              La conversión de referencia es {money(referencePrice(c))}. No incluye flete, impuestos ni costos
              locales.
            </p>
            <External href={rateUrl}>Tipo de cambio del {date(rateDate)}</External>
          </div>
        </Modal>
      )}
    </article>
  )
}
function Radar({ select }: { select: (id: string) => void }) {
  const [market, filter] = useState('')
  const [picked, pick] = useState(params.get('case') || '')
  const [mobile, toggle] = useState(() => !!picked && matchMedia('(max-width: 900px)').matches)
  const [method, show] = useState(false)
  const [checks, update] = useState<CheckIndex>(lastChecks)
  const [checking, pending] = useState(false)
  const [error, warn] = useState('')
  const all = ranked(new Date().toISOString().slice(0, 10), checks)
  const items = market ? all.filter((i) => i.market === market) : all
  const c = items.find((i) => i.id === picked) || items[0]
  useEffect(() => {
    if (c) select(c.id)
  }, [c?.id])
  async function verify() {
    pending(true)
    warn('')
    try {
      const res = await fetch('/api/market-checks', { cache: 'no-store' })
      if (!res.ok) throw Error()
      const report = await res.json()
      if (!report || !all.every((c) => ['ok', 'changed', 'unavailable'].includes(report[c.url]?.status)))
        throw Error()
      const next = { ...report }
      for (const [url, r] of Object.entries(checks))
        if (r.status === 'changed' && report[url]?.status === 'unavailable') next[url] = r
      update(next)
      try {
        sessionStorage.setItem(checkKey, JSON.stringify(next))
      } catch {}
    } catch {
      warn('No pudimos actualizar las fuentes. Se conserva el último informe.')
    } finally {
      pending(false)
    }
  }
  const summary = Object.values(checks)
  return (
    <>
      <div className="mk-title">
        <div>
          <div className="mk-eyebrow">
            <Globe2 size={16} /> Estados Unidos · {date(collected)}
          </div>
          <h1>Negocios para llevar a EE. UU.</h1>
          <p>
            {showMode
              ? 'Elegí un negocio y seguí el recorrido hasta la primera venta simulada.'
              : 'Preventas reales, precios de origen y ciudades donde probar cada producto.'}
          </p>
        </div>
        <div className="mk-tools">
          {hosted &&
            (showMode ? (
              <a className="mk-filter" data-live href="/">
                Salir de demo
              </a>
            ) : (
              <a className="mk-cta" href={'/?show=1&case=' + (c?.id || '')}>
                Demo sin conexión <ArrowRight size={15} />
              </a>
            ))}
          <Discovery />
          <button className="mk-filter" onClick={() => show(true)}>
            Cómo se eligen <ChevronDown size={15} />
          </button>
        </div>
      </div>
      <div className="mk-grid">
        <section className="mk-list">
          <div className="mk-head">
            <div>
              <b>Top {items.length}</b>{' '}
              <span>· {items.filter((i) => i.kind === 'preorder').length} preventas</span>
            </div>
            <label>
              <span>Origen</span>
              <select
                aria-label="Mercado de origen"
                value={market}
                onChange={(e) => {
                  filter(e.target.value)
                  pick('')
                }}
              >
                <option value="">Todos</option>
                {[...new Set(all.map((c) => c.market))].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="mk-row mk-captions">
            <span>#</span>
            <span></span>
            <span>Negocio y destino</span>
            <span>Precio de origen</span>
            <span>Apoyos</span>
            <span />
          </div>
          {items.map((item, i) => (
            <button
              key={item.id}
              className="mk-row"
              aria-pressed={item.id === c?.id}
              onClick={() => {
                pick(item.id)
                history.replaceState(null, '', '/?case=' + item.id + (showMode ? '&show=1' : ''))
                if (matchMedia('(max-width: 900px)').matches) {
                  toggle(true)
                  window.scrollTo(0, 0)
                }
              }}
            >
              <span className="mk-n">{String(i + 1).padStart(2, '0')}</span>
              <MarketPhoto item={item} alt="" />
              <span className="mk-details">
                <strong>{item.title}</strong>
                <small>
                  {item.market} <ArrowRight size={12} /> {item.destination}
                </small>
              </span>
              <span className="mk-price">
                {priceOrigin(item)}
                <small>≈ {money(referencePrice(item))}</small>
              </span>
              <span className="mk-count">
                {item.buyers}
                <small>{label(item)}</small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
          {!items.length && (
            <p className="mk-blank">Sin evidencia vigente. Ampliá el filtro o consultá las fuentes.</p>
          )}
          <div className="mk-foot">
            <span>Ordenado por apoyos a ese precio</span>
            {!showMode && (
              <button onClick={verify} disabled={checking}>
                <RefreshCw size={14} />
                {checking ? 'Comprobando…' : 'Revisar fuentes'}
              </button>
            )}
          </div>
          {!!summary.length && (
            <p className="mk-result" role="status">
              {summary.filter((r) => r.status === 'ok').length} verificadas ·{' '}
              {summary.filter((r) => r.status === 'unavailable').length} sin acceso automático ·{' '}
              {summary.filter((r) => r.status === 'changed').length} retiradas por cambios.
            </p>
          )}
          {error && (
            <p className="mk-result" role="alert">
              {error}
            </p>
          )}
        </section>
        {c && (
          <div className={'mk-focus' + (mobile ? ' mk-open' : '')}>
            <button className="mk-back" onClick={() => toggle(false)}>
              <ArrowLeft size={16} /> Volver al ranking
            </button>
            <EvidenceCard key={c.id} c={c} status={checks[c.url]} />
          </div>
        )}
      </div>
      {method && (
        <Modal title="Cómo elegimos las oportunidades" close={() => show(false)}>
          <div className="mk-sources">
            <p>
              El ranking compara negocios con una fuente pública, un precio y una cantidad de apoyos
              identificables para la misma opción. Quedan afuera los precios publicados sin compradores, las
              vistas y los comentarios.
            </p>
            <p>
              Esta selección reúne preventas financiadas de los últimos dos años. Mostramos hasta diez casos
              del conjunto revisado, por cantidad de apoyos en ese nivel. Ante un empate, primero va el más
              reciente.
            </p>
            <p>
              Los precios en USD son conversiones orientativas. La ciudad sugerida y la adaptación son
              hipótesis comerciales. Todavía hay que comprobar competencia, costos y demanda local.
            </p>
            <p>
              Revisar fuentes vuelve a consultar las campañas del informe. Si una cifra cambia, el caso sale
              de la lista. Si el sitio bloquea el acceso, conservamos la evidencia fechada.
            </p>
            <External href={rateUrl}>Cotizaciones del {date(rateDate)}</External>
          </div>
        </Modal>
      )}
    </>
  )
}

type Live = ShopifyLive & { checkedAt: string }
function Merchant({ id }: { id: string }) {
  const entry = marketEntry(id)
  const activeCases = ranked(new Date().toISOString().slice(0, 10), lastChecks())
  const [idea, set] = useState<Opportunity | undefined>(() => entry && toIdea(entry))
  const [supply, vendors] = useState<SupplyState>()
  const [live, connect] = useState<Live>()
  const [err, warn] = useState('')
  const [loading, wait] = useState(true)
  const [login, ask] = useState(false)
  const [signing, sign] = useState(false)
  const [review, open] = useState(false)
  const [price, edit] = useState<string | undefined>(() => {
    const offer = params.get('price')
    return offer && /^\d{1,6}(?:\.\d{1,2})?$/.test(offer) && Number(offer) > 0 ? offer : undefined
  })
  const [version, refresh] = useState(0)
  useEffect(() => {
    if (!/^[a-f0-9]{12}$/.test(id)) {
      warn('El producto no existe.')
      return
    }
    const abort = new AbortController()
    const load = async (path: string) => {
      const r = await api('/api/supply/' + id + path, { signal: abort.signal })
      if (!r.ok) throw Error()
      return r.json()
    }
    void Promise.all([entry ? Promise.resolve(toIdea(entry)) : load('/idea'), load('')])
      .then(([o, s]) => {
        if (!abort.signal.aborted && o.id === id) {
          if (!entry) set(o)
          vendors(s)
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) warn('No se pudo leer la ficha del producto.')
      })
    return () => abort.abort()
  }, [id])
  useEffect(() => {
    if (!idea || idea.kind !== 'Producto' || showMode) return
    const controller = new AbortController()
    wait(true)
    warn('')
    connect(undefined)
    async function read() {
      const res = await fetch(hosted ? '/api/merchant' : '/api/shopify-live/' + id, {
        method: 'POST',
        headers: { 'x-onda-store': '1', 'Content-Type': 'application/json' },
        body: hosted ? JSON.stringify({ action: 'live', ideaId: id }) : undefined,
        signal: controller.signal,
        cache: 'no-store',
        redirect: 'error',
      })
      const data = await res.json()
      if (controller.signal.aborted) return
      if (hosted && (data.login || res.status === 401)) {
        ask(true)
        return
      }
      if (!res.ok) throw Error(data.error || 'No se pudo conectar a Shopify.')
      ask(false)
      if (data.productVariants.nodes.length > 1)
        throw Error('Hay varios productos con el mismo SKU. Revisalos en Shopify antes de continuar.')
      connect(data)
    }
    const reload = () => refresh((n) => n + 1)
    window.addEventListener('onda:shopify-saved', reload)
    void read()
      .catch((e) => {
        if (!controller.signal.aborted) warn(e.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) wait(false)
      })
    return () => {
      controller.abort()
      window.removeEventListener('onda:shopify-saved', reload)
    }
  }, [idea, id, version])
  if (!idea && !err) return <Loading variant="merchant" />
  if (!idea || idea.kind !== 'Producto')
    return (
      <p className="mk-blank">
        {err || (idea ? 'Solo se pueden cargar productos físicos.' : 'Leyendo ficha…')} <a href="/">Volver</a>
      </p>
    )
  if (entry && !activeCases.some((c) => c.id === id))
    return (
      <p className="mk-blank">
        La evidencia cambió o venció. Revisá la fuente antes de preparar este producto.{' '}
        <a href="/">Volver al ranking</a>
      </p>
    )
  const listing = storeCopy(idea)
  const v = live?.productVariants.nodes[0],
    p = v?.product
  const saved =
    p &&
    'https://admin.shopify.com/store/' +
      live!.shop.myshopifyDomain.split('.')[0] +
      '/products/' +
      p.id.split('/').pop()
  const remotePrice = v ? Number(v.price) : undefined
  const draft = {
    title: listing.title,
    sku: listing.sku,
    description: [listing.description, listing.includes, entry ? '' : 'Concept images. Coming soon.']
      .join(' ')
      .trim(),
    price: Number(price ?? idea.price),
  }
  const ready =
    !!live &&
    !p &&
    draft.price > 0 &&
    draft.price <= 999999.99 &&
    Number(draft.price.toFixed(2)) === draft.price
  const actual = p?.status === 'ACTIVE' ? 'Activo' : p?.status === 'DRAFT' ? 'Borrador' : p?.status
  return (
    <div className="mk-merchant">
      <div className="mk-title">
        <div>
          <a href={entry ? '/?case=' + id : '/'}>
            <ArrowLeft size={15} /> Volver a oportunidades
          </a>
          <h1>{p?.title || listing.title}</h1>
          <p>
            {listing.sku} · {entry ? entry.destination : 'Estados Unidos'}
          </p>
        </div>
        <label className="mk-choose">
          Producto{' '}
          <select
            aria-label="Producto en Shopify"
            value={id}
            onChange={(e) => location.assign(merchantPath(e.target.value))}
          >
            <optgroup label="Catálogo de Onda">
              <option value="715db72efe9a">Market Tomato Tote</option>
              <option value="8bad003c3674">The Handoff Board</option>
            </optgroup>
            <optgroup label="Oportunidades">
              {activeCases.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.en}
                </option>
              ))}
            </optgroup>
            {!entry && !['715db72efe9a', '8bad003c3674'].includes(id) && (
              <option value={id}>{listing.title}</option>
            )}
          </select>
        </label>
      </div>
      <div className="mk-grid mk-order">
        <section className="mk-card">
          <div className="mk-preview">
            {entry ? (
              entry.slug === 'fan-bag' ? (
                <div className="mk-cover">
                  <MarketPhoto item={entry} fetchPriority="high" />
                  <MarketPhoto item={entry} detail alt={entry.title + ' en uso'} />
                </div>
              ) : (
                <MarketPhoto item={entry} fetchPriority="high" />
              )
            ) : id === '8bad003c3674' ? (
              <img src="/relay.png" alt="Relay" />
            ) : (
              <ProductPhoto idea={idea} />
            )}
          </div>
          <div className="mk-body">
            <small>Imagen conceptual · IA · Ficha en inglés</small>
            <h2>{p?.title || draft.title}</h2>
            <p>{p?.description || draft.description}</p>
            {!p && <b>{money(draft.price)} · Precio propuesto</b>}
            {entry && (
              <p>
                <External href={entry.url}>
                  {entry.business} · {priceOrigin(entry)}
                </External>
              </p>
            )}
            {!supply && !err ? (
              <Loading variant="card" label="Consultando proveedores…" />
            ) : supply?.offers.length ? (
              <>
                <h3>Proveedores de referencia</h3>
                {supply.offers.slice(0, 3).map((o) => (
                  <div className="mk-vendor" key={o.url}>
                    <External href={o.url}>{o.vendor}</External>
                    <b>
                      {o.tiers.length
                        ? money(o.tiers[0].price) + (o.pack > 1 ? ' / ' + o.pack : ' c/u')
                        : 'A cotizar'}
                    </b>
                    <small>
                      {o.item} · {o.basis === 'component' ? 'Solo componente · ' : ''}Mínimo{' '}
                      {o.minimum ?? 'sin confirmar'} · {o.lead}
                    </small>
                  </div>
                ))}
                <small>
                  Precios de catálogo. Confirmá el producto final, flete y plazo con el proveedor.
                </small>
              </>
            ) : (
              <p>Sin proveedor confirmado para este diseño. Cotizá una muestra antes de ofrecer stock.</p>
            )}
            <a className="mk-secondary" href={'/?suppliers=' + id}>
              {supply?.offers.length ? 'Comparar proveedores' : 'Ver opciones de abastecimiento'}{' '}
              <ArrowUpRight size={15} />
            </a>
          </div>
        </section>
        <aside className="mk-card mk-body mk-connection">
          <div className="mk-route">
            <Store size={16} /> Shopify · USD
          </div>
          <h2>
            {live?.shop.name || (loading ? 'Consultando Shopify…' : login ? 'Conectá tu tienda' : 'Shopify')}
          </h2>
          {loading ? (
            <Loading variant="card" label="Verificando producto y stock en Shopify…" />
          ) : login ? (
            <>
              <p>
                Ingresá con la cuenta propietaria para revisar el producto, las imágenes y el precio antes de
                guardar.
              </p>
              {params.get('access') === 'failed' && (
                <p role="alert">No pudimos verificar el acceso. Usá la cuenta propietaria de la tienda.</p>
              )}
              <a
                className="mk-cta"
                onClick={() => sign(true)}
                href={'/api/merchant?login=' + id + (price ? '&price=' + encodeURIComponent(price) : '')}
              >
                {signing ? 'Abriendo Shopify…' : 'Ingresar con Shopify'} <ArrowRight size={17} />
              </a>
              <small>Solo se crean borradores privados con stock cero.</small>
            </>
          ) : (
            <>
              {err && <p role="alert">{err}</p>}
              {live && (
                <>
                  <small className="mk-connected">
                    <CheckCircle2 size={15} /> {live.shop.myshopifyDomain} ·{' '}
                    {live.shop.plan.publicDisplayName}
                  </small>
                  {p ? (
                    <>
                      <div className="mk-proof">
                        <strong>
                          {actual} · {money(remotePrice!)}
                        </strong>
                        <p>
                          {p.media.nodes.filter((m) => m.status === 'READY').length}{' '}
                          {p.media.nodes.filter((m) => m.status === 'READY').length === 1
                            ? 'imagen lista'
                            : 'imágenes listas'}{' '}
                          · Stock {v?.inventoryQuantity ?? 'sin confirmar'}
                        </p>
                        <small>
                          {p.publishedAt ? 'Publicado en Shopify' : 'Sin publicar'}
                          {v?.inventoryPolicy === 'DENY' ? ' · Venta bloqueada al agotar stock' : ''}
                        </small>
                      </div>
                      <a className="mk-cta" href={saved} target="_blank" rel="noreferrer">
                        Abrir producto en Shopify <ExternalLink size={16} />
                      </a>
                      {p.status === 'ACTIVE' && p.publishedAt && (
                        <External
                          href={
                            'https://' +
                            live.shop.myshopifyDomain +
                            '/products/' +
                            encodeURIComponent(p.handle)
                          }
                        >
                          Ver en la tienda online
                        </External>
                      )}
                    </>
                  ) : (
                    <>
                      <label className="mk-input">
                        Precio propuesto en USD
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={price ?? String(idea.price)}
                          onChange={(e) => edit(e.target.value)}
                        />
                      </label>
                      <small>
                        {entry
                          ? 'Equivalencia en dólares del precio de origen. Validá costos y precio en el mercado local.'
                          : 'Precio a validar en Estados Unidos.'}
                      </small>
                      <p>
                        El SKU está libre. Se creará un borrador con imagen, stock cero y ventas bloqueadas
                        cuando se agote el inventario.
                      </p>
                      <button className="mk-cta" disabled={!ready} onClick={() => open(true)}>
                        Revisar borrador <ArrowRight size={16} />
                      </button>
                    </>
                  )}
                  <small>Verificado en Shopify · {new Date(live.checkedAt).toLocaleString('es-AR')}</small>
                </>
              )}
              <button
                className="mk-secondary"
                disabled={loading || review}
                onClick={() => refresh((n) => n + 1)}
              >
                <RefreshCw size={14} /> Actualizar desde Shopify
              </button>
            </>
          )}
          {hosted && (
            <a href={demoPath(id)} className="mk-secondary">
              Simular lanzamiento sin conexión <ArrowRight size={15} />
            </a>
          )}
          <a href={'/?campaign=' + id} className="mk-secondary">
            Preparar campaña UGC <ArrowRight size={15} />
          </a>
          {hosted && live && (
            <button
              className="mk-secondary"
              onClick={async () => {
                const r = await fetch('/api/merchant', {
                  method: 'POST',
                  headers: { 'x-onda-store': '1', 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'logout' }),
                })
                if (r.ok) location.reload()
              }}
            >
              Cerrar sesión de Onda
            </button>
          )}
          {id === '8bad003c3674' && (
            <External href={deployed + '/products/the-handoff-board'}>Ver ficha de Relay en Onda</External>
          )}
          <div className="mk-rule">
            <ShieldCheck size={18} />
            <span>
              La publicación se confirma en el administrador de Shopify. Verificá imágenes, variantes, cobros,
              envíos y disponibilidad antes de vender.
            </span>
          </div>
        </aside>
      </div>
      {review && (
        <ShopExport
          reviewOnOpen
          product={draft}
          inventory={{ ideaId: id, units: 0 }}
          close={() => open(false)}
        />
      )}
    </div>
  )
}
function ProductPhoto({ idea }: { idea: Opportunity }) {
  return (
    <div className="mk-visual">
      <ProductPhotoView o={idea} />
    </div>
  )
}
function App() {
  const [selected, select] = useState(params.get('sell') || params.get('case') || '8bad003c3674')
  return (
    <div className="mk">
      <Top id={selected} />
      <main className="mk-wrap">
        {params.has('sell') ? <Merchant id={params.get('sell')!} /> : <Radar select={select} />}
      </main>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
