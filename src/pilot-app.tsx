import { Loading } from './loading.tsx'
import { api as ondaRequest } from './api.ts'
import { useState, useEffect, useRef, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeft,
  ArrowUpRight,
  ArrowRight,
  Check,
  ChevronRight,
  ChartNoAxesCombined,
  Clapperboard,
  ExternalLink,
  FlaskConical,
  ShoppingBag,
  Store,
  PackageCheck,
} from 'lucide-react'
import { assumptions, compare, estimate, supplierStatus, type Vendor, type SupplyState } from './supply.ts'
import type { Opportunity } from './research.ts'
import {
  currentBrief,
  loadPlan,
  suggestions,
  networks,
  angles,
  campaignStorage,
  campaignKey,
  type Network,
  type Settings,
} from './campaign.ts'
import { preview } from './assumptions.ts'
import { storeCopy } from './store-copy.ts'
import { Art, Wordmark } from './store-visuals.tsx'
import { CampaignStudio } from './launch.tsx'
import { ShopExport } from './shop-export.tsx'
import {
  cents,
  dollars,
  money,
  flagship,
  loadShop,
  shopPath,
  campaignPath,
  shopProduct,
  dashboardPath,
  rememberShop,
  savedShops,
  makePlan,
  fromProject,
  fromSelection,
  outcome,
  runway,
  totals,
  type PilotShop,
  type PilotPlan,
} from './commerce.ts'
import { Storefront } from './storefront.tsx'
import { ShiftProof, saveBrowserDraft } from './shift-proof.tsx'
import { hosted, showMode } from './hosted.ts'
import { DemandPlan, DemandResults } from './demand.tsx'
import { mediumLabel, type DemandScenario } from './demand.ts'
import '@fontsource-variable/fraunces/index.css'
import './pilot.css'
import { ShopProof, EngineReceipt, useShopProof } from './store-receipt.tsx'

const params = new URLSearchParams(location.search)
const steps = ['Señales', 'Proveedor', 'Tienda', 'UGC', 'Ads', 'Compra', 'Resultados']
const forward = [
  'Comparar proveedores',
  'Preparar tienda',
  showMode ? 'Simular tienda Shopify' : hosted ? 'Crear tienda de prueba' : 'Crear tienda privada en Vendure',
  'Simular UGC + Ads',
  'Simular clic en el anuncio',
]
const demo = '/?demo=completa'

function Frame({ children, step, back }: { children: ReactNode; step?: number; back?: (s: number) => void }) {
  return (
    <div className="pf">
      <header>
        <div className="pf-bar">
          <a className="brand" href="/">
            <img src="/onda.svg" alt="" />
            Onda
          </a>
          <span className="pf-pill">
            <FlaskConical size={14} />
            {showMode ? 'Demo sin conexión' : hosted ? 'Demo web' : 'Demo local'}
          </span>
          <a href="/?tiendas=1">
            <Store size={16} />
            Mis tiendas
          </a>
          <a href="/" className="pf-home">
            Volver al radar <ArrowUpRight size={15} />
          </a>
        </div>
      </header>
      <main>
        {step != null && (
          <div className="pf-track">
            {steps.map((name, i) => (
              <button
                key={name}
                aria-current={i === step ? 'step' : undefined}
                disabled={i >= step || !back}
                className={i <= step ? 'pf-lit' : ''}
                onClick={() => back?.(i)}
              >
                <span>{i < step ? <Check size={15} /> : i + 1}</span>
                {name}
              </button>
            ))}
          </div>
        )}
        {children}
      </main>
    </div>
  )
}
function Export({ plan, saved }: { plan: PilotPlan; saved?: string }) {
  const [show, set] = useState(false)
  return (
    <>
      <button type="button" className="pf-link" onClick={() => set(true)}>
        <ShoppingBag size={16} />
        {hosted ? 'CSV para Shopify' : saved ? 'Ver ficha de Shopify' : 'Exportar a Shopify'}
      </button>
      {show && (
        <ShopExport
          saved={saved}
          product={shopProduct(plan)}
          inventory={{ ideaId: plan.ideaId, units: 0 }}
          close={() => set(false)}
        />
      )}
    </>
  )
}
function Metrics({ data }: { data: [string, string | number][] }) {
  return (
    <div className="pf-numbers">
      {data.map(([k, v]) => (
        <div key={k}>
          <small>{k}</small>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  )
}
function UnitCosts({ plan: p }: { plan: PilotPlan }) {
  return (
    <details className="pf-detail">
      <summary>Ver costos y supuestos</summary>
      <div>
        {(
          [
            ['Compra inicial y preparación', p.purchase],
            ['Valor de stock por unidad', p.stockCost],
            ['Gasto variable por venta', p.variable],
            ['Contenido de creadores', p.creators * p.fee],
            ['Otros gastos fijos', p.overhead],
          ] as const
        )
          .filter(([label]) => p.minLot > 0 || !label.includes('stock'))
          .map(([name, n]) => (
            <p key={name}>
              <span>{name}</span>
              <b>{money(n)}</b>
            </p>
          ))}
        <small>
          {p.costNote} {p.minLot > 0 && 'El costo de stock está incluido en la compra.'} El gasto variable
          incluye adquisición y procesamiento. Sin impuestos ni devoluciones.
        </small>
      </div>
    </details>
  )
}
function keepBrief(idea: string, variant: string, s: Settings, channel: Network) {
  try {
    localStorage.setItem(
      campaignStorage + campaignKey(idea, variant),
      JSON.stringify({ ...s, testChannel: channel }),
    )
  } catch {
    /* Local storage is optional for checkout. */
  }
}
const editor = (id: string, variant: string) => '/?campaign=' + id + '&creative=' + variant
function Builder({ o, offers, links }: { o: Opportunity; offers: Vendor[]; links?: SupplyState['links'] }) {
  const [step, go] = useState(params.get('step') === 'ugc' ? 3 : params.get('step') === 'tienda' ? 2 : 0)
  const [selection] = useState(() => fromSelection(params))
  const pick = selection && links?.[selection.offer.url]?.status !== 'gone' ? selection : undefined
  const [project] = useState(() => (params.has('project') ? fromProject(o.id) : undefined))
  const [variant] = useState(() => crypto.randomUUID())
  const [creative, edit] = useState(() => {
    const c = params.get('demo') === 'completa' ? suggestions() : loadPlan(o.id, params.get('creative'))
    const budget = pick?.inputs.production
    if (budget === undefined || c.creators * c.fee === budget) return c
    const creators =
      budget === 0 ? 0 : c.creators > 0 && cents(budget / c.creators) * c.creators === budget ? c.creators : 1
    return { ...c, creators, fee: creators ? budget / creators : 0 }
  })
  const [channel, choose] = useState(creative.testChannel ?? creative.platforms[0])
  const [demand, setDemand] = useState<DemandScenario>(creative.creators ? 'test' : 'ugc')
  const [shop, setShop] = useState<PilotShop>()
  const editorVariant = hosted && shop ? shop.id : variant
  useEffect(() => {
    function sync(e: StorageEvent) {
      if (e.key !== campaignStorage + campaignKey(o.id, editorVariant) || !e.newValue) return
      const data = loadPlan(o.id, editorVariant)
      edit(data)
      if (!data.platforms.includes(channel)) choose(data.platforms[0])
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [o.id, editorVariant, channel])
  const [listing, write] = useState(() => storeCopy(o))
  const [error, warn] = useState('')
  const [busy, setBusy] = useState(false)
  const [base] = useState(() => {
    const a = assumptions(o, creative.creators * creative.fee)
    if (pick) return pick.inputs
    if (project) return { ...(project.comparison?.input ?? a), price: preview(project).model.price }
    return a
  })
  const [price, setPrice] = useState(String(base.price))
  const validPrice = Number(price) > 0 && Number(price) <= 999999.99 && cents(Number(price)) === Number(price)
  const valid =
    validPrice &&
    [listing.brand, listing.title, listing.description].every(
      (t) => !!t.trim() && !/[<>@]|https?:\/\//iu.test(t),
    )
  const cost = validPrice ? Number(price) : base.price
  const a = {
    ...base,
    price: cost,
    production: creative.creators * creative.fee,
    ...(base.price !== cost ? { processing: cents(0.3 + cost * 0.03), cac: cents(cost * 0.18) } : {}),
  }
  const ranked = compare(offers, a, links).filter((x) => x.result)
  const [v, select] = useState<Vendor | undefined>(() => pick?.offer ?? (project ? undefined : ranked[0]?.v))
  const [simulated, simulate] = useState(false)
  const useProject = !!(project && !v)
  const result = v && estimate(v, a)
  const waiver = result?.setup ? 'setup' : 'freight'
  const canSimulate = !!(result?.[waiver] && v !== pick?.offer)
  const vendor = simulated && v ? { ...v, [waiver]: 0 } : v
  const b = currentBrief(o, creative)
  const goods = o.kind === 'Producto'
  const plan = makePlan(
    o,
    a,
    { listing, channel, hook: b.hook, creators: creative.creators, fee: creative.fee },
    {
      vendor,
      quoted: pick?.quoted && v === pick.offer,
      project: useProject ? project : undefined,
      sample: simulated,
    },
  )
  plan.demand = creative.creators ? demand : 'ugc'
  const proof = useShopProof(plan, goods && step === 2)
  const target = Math.min(a.sales, plan.units)
  const forecast = outcome(plan, target)
  const quotes = '/?suppliers=' + o.id + '&quotes=1' + (hosted ? '&example=1' : '')
  const options = ranked.map((x) => x.v).filter((x) => x.url !== pick?.offer.url)
  if (pick) options.unshift(pick.offer)
  const launch = useRef({ key: '', body: '' })
  const locked = useRef(false)
  function move(i: number) {
    if (!busy) {
      go(i)
      warn('')
      window.scrollTo(0, 0)
    }
  }
  function changeVendor(next?: Vendor) {
    select(next)
    simulate(false)
  }
  function saveCreative(shopId: string) {
    keepBrief(o.id, shopId, creative, channel)
    if (hosted && step >= 3) saveBrowserDraft(o, creative, shopId)
  }
  async function next() {
    if (step < 2) {
      move(step + 1)
      return
    }
    if (locked.current || !valid) return
    locked.current = true
    setBusy(true)
    warn('')
    try {
      if (step === 2 || (step === 3 && !shop)) {
        const body = JSON.stringify(plan)
        if (launch.current.body !== body) launch.current = { body, key: crypto.randomUUID() }
        const draft = await loadShop('', { key: launch.current.key, plan })
        if (!draft.catalog)
          throw Error(
            hosted
              ? 'No se pudo guardar la tienda en este navegador.'
              : 'Falta confirmar la ficha en Vendure. Reiniciá el servidor de Onda.',
          )
        rememberShop(draft)
        setShop(draft)
        saveCreative(draft.id)
        go(step + 1)
        setBusy(false)
        locked.current = false
        window.scrollTo(0, 0)
        return
      }
      if (!shop) throw Error('Primero creá la tienda.')
      if (step === 3) {
        saveCreative(shop.id)
        locked.current = false
        setBusy(false)
        go(4)
        window.scrollTo(0, 0)
        return
      }
      const { hook, creators, fee } = plan
      const s = await loadShop('/' + shop.id + '/campaign', {
        channel,
        hook,
        creators,
        fee,
        demand: plan.demand,
      })
      saveCreative(s.id)
      rememberShop(s)
      location.assign(campaignPath(s) + (showMode ? '&show=1' : ''))
    } catch (e) {
      warn(e instanceof Error ? e.message : 'No se pudo guardar la tienda.')
      setBusy(false)
      locked.current = false
    }
  }
  if (step === 3)
    return (
      <Frame step={3} back={move}>
        <div className="pf-s3">
          <CampaignStudio
            o={o}
            saved={creative}
            variant={hosted ? editorVariant : undefined}
            set={(data) => {
              edit(data)
              if (!data.platforms.includes(channel)) choose(data.platforms[0])
            }}
            flow={{
              brand: listing.brand,
              next,
              action: shop ? forward[3] : 'Crear tienda y simular Ads',
              back: () => move(2),
              error,
              busy,
            }}
          />
        </div>
      </Frame>
    )
  return (
    <Frame step={step} back={move}>
      <div className={'pf-sheet card pf-s' + step}>
        <div className="pf-feature">
          {step === 1 ? (
            <div className="pf-economics">
              <span className="pf-kicker">
                <ChartNoAxesCombined size={17} />
                Proyección · {target} ventas
              </span>
              <h2>{money(forecast.profit)}</h2>
              <p>Ganancia estimada · {forecast.margin?.toFixed(1)} % de margen</p>
              <div className="pf-stats">
                {(
                  [
                    ['Facturación', money(forecast.gross)],
                    ['Compra inicial', money(plan.purchase)],
                    [goods ? 'Stock inicial' : 'Capacidad', plan.units],
                    ['Caja al vender ' + target, money(forecast.cash)],
                    [
                      'Recuperás la inversión',
                      forecast.payback ? forecast.payback + ' ventas' : 'Fuera del lote',
                    ],
                  ] as const
                ).map(([k, val]) => (
                  <div key={k}>
                    <span>{k}</span>
                    <b>{val}</b>
                  </div>
                ))}
              </div>
              <UnitCosts plan={plan} />
            </div>
          ) : step === 2 ? (
            <>
              <div className="pf-preview" lang="en">
                <Wordmark brand={listing.brand} />
                <div className="pf-preview-img">
                  <Art o={o} />
                </div>
                <div>
                  <b>{listing.title}</b>
                  <strong>{dollars(cost)}</strong>
                </div>
                <p>{listing.tagline}</p>
              </div>
              {goods && <ShopProof proof={proof} plan={plan} />}
            </>
          ) : step === 4 ? (
            <>
              <div className="pf-video" lang="en">
                <Art o={o} life />
                <div>
                  <strong>
                    {networks[channel]} · {creative.duration}s
                  </strong>
                  <b>{b.hook}</b>
                  <button disabled={busy || !valid} onClick={next}>
                    Shop {listing.brand} <ArrowRight size={16} />
                  </button>
                </div>
              </div>
              {shop && <EngineReceipt shop={shop} />}
            </>
          ) : (
            <>
              <Art o={o} />
              <span className="pf-caption">Concepto de producto · {listing.brand}</span>
            </>
          )}
        </div>
        <section className="pf-content">
          <div className="pf-kicker">
            {
              [
                o.sector + ' · USA',
                goods ? 'Abastecimiento en USA' : 'Herramientas y costos',
                'Ficha para USA · USD',
                'Campaña UGC',
                hosted && !showMode ? 'Demanda · UGC + Ads' : 'SideShift · UGC + Ads',
              ][step]
            }
          </div>
          {step === 0 && (
            <>
              <h1>{o.title}</h1>
              <p>{o.problem}</p>
              <h3>Qué vamos a vender</h3>
              <p>{o.offer}</p>
              <div className="pf-product">
                <span>{listing.title}</span>
                <b>{money(cost)}</b>
              </div>
              <h3>Señales del radar</h3>
              <div className="pf-signals">
                {o.evidence.slice(0, 3).map((e) => (
                  <a key={e.id} href={e.url} target="_blank" rel="noreferrer" title={e.title}>
                    <b>{e.source}</b>
                    <span>{e.title}</span>
                    <ArrowUpRight size={15} />
                  </a>
                ))}
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <h1>Elegí el proveedor</h1>
              <p>
                {target} ventas a {money(cost)}. Se priorizan tarifas con enlaces accesibles y mayor saldo
                estimado.
              </p>
              <div className="pf-options">
                {project && (
                  <button aria-pressed={useProject} onClick={() => changeVendor()}>
                    Usar costos de mi proyecto
                  </button>
                )}
                {options.map((x, i) => {
                  const r = estimate(x, a)
                  return (
                    <button key={i} onClick={() => changeVendor(x)} aria-pressed={v === x}>
                      <i />
                      <span>
                        <b>{x.vendor}</b>
                        <small>
                          {pick?.quoted && x === pick.offer ? 'Oferta revisada · ' : ''}
                          {r ? money(r.rate) : 'A cotizar'}
                          {x.pack > 1
                            ? ' / pack de ' + x.pack
                            : x.basis === 'monthly'
                              ? ' / mes'
                              : ' c/u'} · {x.minimum ? 'Mín. ' + x.minimum : 'Mín. a confirmar'}
                          {x.daysMax != null
                            ? ' · ' +
                              {
                                delivery: 'Entrega',
                                production: 'Prod.',
                                dispatch: 'Despacho',
                                access: 'Acceso',
                                unknown: 'Plazo',
                              }[x.stage] +
                              ' ≤ ' +
                              x.daysMax +
                              ' d'
                            : ''}
                        </small>
                      </span>
                      <strong>{r ? money(v === x && simulated ? plan.purchase : r.purchase) : '—'}</strong>
                    </button>
                  )
                })}
              </div>
              {v ? (
                <>
                  <small>
                    <a target="_blank" rel="noreferrer" href={v.url}>
                      {v.item} <ExternalLink size={13} />
                    </a>{' '}
                    · {supplierStatus(links?.[v.url])} · {v.checked}
                    <br />
                    {v.lead}
                  </small>
                  {canSimulate && (
                    <button className="pf-test" aria-pressed={simulated} onClick={() => simulate(!simulated)}>
                      {simulated ? <Check size={16} /> : <FlaskConical size={16} />}
                      {simulated ? 'Quitar simulación' : 'Simular negociación'} · sin{' '}
                      {waiver === 'setup' ? 'cargo inicial' : 'flete'} (−{money(result![waiver])})
                    </button>
                  )}
                </>
              ) : (
                <p>{plan.costNote}</p>
              )}
              <a className="pf-link" href={quotes} target="_blank" rel="noreferrer">
                {hosted ? 'Simular cotizaciones' : 'Revisar cotizaciones reales'} <ArrowUpRight size={15} />
              </a>
            </>
          )}
          {step === 2 && (
            <>
              <h1>{showMode ? 'Shopify · Ficha de producto' : 'Prepará tu tienda'}</h1>
              <p>
                Onda carga las imágenes, la descripción, el precio y {goods ? 'el stock' : 'los cupos'}{' '}
                {hosted
                  ? 'en una tienda de prueba privada en este navegador.'
                  : 'en Vendure. La tienda queda privada en esta computadora.'}
              </p>
              <div className="pf-fields">
                <label>
                  Marca
                  <input
                    value={listing.brand}
                    maxLength={80}
                    onChange={(e) => write({ ...listing, brand: e.target.value })}
                  />
                </label>
                <label>
                  Precio en USD
                  <input
                    type="number"
                    min=".01"
                    step=".01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                  />
                </label>
                <label>
                  Nombre del producto
                  <input
                    value={listing.title}
                    maxLength={180}
                    onChange={(e) => write({ ...listing, title: e.target.value })}
                  />
                </label>
                <label>
                  Descripción
                  <textarea
                    rows={3}
                    value={listing.description}
                    maxLength={2400}
                    onChange={(e) =>
                      write({ ...listing, description: e.target.value.replace(/[\r\n\t]/g, ' ') })
                    }
                  />
                </label>
              </div>
              {!valid && (
                <p role="alert">Usá texto simple sin enlaces y un precio positivo con hasta dos decimales.</p>
              )}
              <p>
                {plan.vendor} · {plan.units} {goods ? 'unidades' : 'cupos'} · Margen estimado{' '}
                {forecast.margin?.toFixed(1)} %
              </p>
              {showMode && <p className="pf-kicker">Simulación · No se modifica Shopify</p>}
              {showMode && o.id === '1e58236c11a2' && (
                <p>Shopify · 13 dic 2026 · Borrador verificado por USD 48,70 con una imagen y stock cero.</p>
              )}
              {showMode && o.id === '8bad003c3674' && (
                <p>Shopify · 13 dic 2026 · Ficha activa por USD 24 con dos imágenes y stock cero.</p>
              )}
              {!showMode && goods && valid && <Export saved={proof?.url} plan={plan} />}
            </>
          )}
          {step === 4 && (
            <>
              <h1>Del video a la venta</h1>
              <p>
                Elegí dónde probar el video. Compará los clics y pedidos que proyecta Onda con y sin pauta.
              </p>
              <ShiftProof
                o={o}
                plan={plan}
                settings={creative}
                variant={hosted ? editorVariant : undefined}
                editor={editor(o.id, editorVariant)}
                onEdit={() => keepBrief(o.id, editorVariant, creative, channel)}
              />
              <div className="pf-tabs">
                {(Object.keys(networks) as Network[]).map((k) => (
                  <button key={k} aria-pressed={channel === k} onClick={() => choose(k)}>
                    {networks[k]}
                  </button>
                ))}
              </div>
              <details className="pf-scenes">
                <summary>
                  <Clapperboard size={17} />
                  Guion para creadores · {angles[creative.angle]}
                  <ChevronRight size={16} />
                </summary>
                <div className="pf-tabs">
                  {(Object.keys(angles) as (keyof typeof angles)[]).map((k) => (
                    <button
                      key={k}
                      aria-pressed={creative.angle === k}
                      onClick={() => edit({ ...creative, angle: k })}
                    >
                      {angles[k]}
                    </button>
                  ))}
                </div>
                <ol className="pf-script" lang="en">
                  {b.shots.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              </details>
              <DemandPlan plan={plan} onChange={setDemand} />
              <small>Videos y pauta simulados. Sin publicaciones ni gasto real.</small>
            </>
          )}
          <div className="pf-bottom">
            {error && <p role="alert">{error}</p>}
            <div>
              {step > 0 && (
                <button
                  className="outline"
                  disabled={busy}
                  aria-label="Volver"
                  onClick={() => move(step - 1)}
                >
                  <ArrowLeft size={19} />
                </button>
              )}
              <button className="primary" disabled={busy || (step >= 2 && !valid)} onClick={next}>
                {busy
                  ? step === 2
                    ? hosted
                      ? 'Creando tienda de prueba…'
                      : 'Cargando producto en Vendure…'
                    : 'Abriendo la tienda…'
                  : step === 4 && plan.demand === 'ugc'
                    ? 'Simular clic en el video UGC'
                    : forward[step]}
                <ArrowRight size={18} />
              </button>
            </div>
          </div>
        </section>
      </div>
    </Frame>
  )
}

function Sales({ shop, o }: { shop: PilotShop; o: Opportunity }) {
  const [s, update] = useState(shop)
  useEffect(() => {
    let active = true
    function refresh() {
      if (document.hidden) return
      loadShop('/' + shop.id)
        .then((data) => {
          if (active) update((prev) => (data.orders.length > prev.orders.length ? data : prev))
        })
        .catch(() => {})
    }
    window.addEventListener('focus', refresh)
    const timer = window.setInterval(refresh, 5000)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [shop.id])
  const [pace, setPace] = useState(4)
  const p = s.plan
  const t = totals(s)
  const forecast = runway(s, pace)
  const goods = p.minLot > 0
  const proof = useShopProof(p, goods)
  const marketing = s.orders.filter((order) => order.channel === p.channel)
  const revenue = marketing.reduce((sum, x) => sum + x.total, 0)
  return (
    <Frame step={6}>
      <div className="pf-title">
        <div>
          <div className="pf-kicker">
            {p.listing.brand} · {p.listing.title}
          </div>
          <h1>Ventas y {goods ? 'stock' : 'capacidad'}</h1>
        </div>
        <div className="pf-sales-links">
          <a href={campaignPath(s, 'ugc')} className="outline">
            Probar clic UGC
          </a>
          {p.demand !== 'ugc' && (
            <a href={campaignPath(s, 'paid_social')} className="primary">
              Probar anuncio en {networks[p.channel]} <ArrowRight size={17} />
            </a>
          )}
        </div>
      </div>
      <div className="pf-catalog-row">
        <EngineReceipt shop={s} />
        {goods && <ShopProof proof={proof} plan={p} />}
      </div>
      <div className="pf-sales card">
        <Metrics
          data={[
            ['Pedidos de prueba', s.orders.length],
            ['Facturación de prueba', money(t.gross)],
            ['Contribución por unidad', money(t.unit)],
            [
              goods ? (hosted ? 'Stock de prueba' : 'Stock disponible') : 'Cupos disponibles',
              t.remaining + ' / ' + p.units,
            ],
          ]}
        />
      </div>
      <div className="pf-columns">
        <div className="card pf-box">
          <h2>¿De dónde vienen las ventas?</h2>
          <div className="pf-ad">
            <div>
              <Art o={o} life />
            </div>
            <span>
              <b>
                {networks[p.channel]} · {money(revenue)}
              </b>
              <p>{p.hook}</p>
              <small>
                {marketing.length === 1 ? '1 pedido atribuido' : marketing.length + ' pedidos atribuidos'} al
                enlace de campaña
              </small>
            </span>
          </div>
          <ShiftProof o={o} plan={p} variant={hosted ? s.id : undefined} />
          <DemandResults shop={s} />
          <h3>Últimos pedidos</h3>
          {!s.orders.length && <p>Todavía no hay pedidos. Abrí la tienda para probar una compra.</p>}
          <div className="pf-orders">
            {[...s.orders]
              .reverse()
              .slice(0, 5)
              .map((x) => (
                <div key={x.key}>
                  <b>#{x.number}</b>
                  <span>
                    {x.channel === 'direct' ? 'Directo' : networks[x.channel]}
                    {x.medium && <small>{mediumLabel(x)}</small>}
                  </span>
                  <span>× {x.qty}</span>
                  <b>{money(x.total)}</b>
                </div>
              ))}
          </div>
          <div className="pf-actions">
            <a href={shopPath(s)}>
              Abrir tienda sin anuncio <ArrowUpRight size={15} />
            </a>
            <a
              href={editor(p.ideaId, s.id)}
              onClick={() => {
                try {
                  if (localStorage.getItem(campaignStorage + campaignKey(p.ideaId, s.id))) return
                } catch {
                  return
                }
                const initial = suggestions()
                initial.creators = p.creators
                initial.fee = p.fee
                initial.angle =
                  (Object.keys(angles) as Settings['angle'][]).find(
                    (angle) => currentBrief(o, { ...initial, angle }).hook === p.hook,
                  ) ?? 'demo'
                initial.edits[initial.angle] = { ...currentBrief(o, initial), hook: p.hook }
                keepBrief(p.ideaId, s.id, initial, p.channel)
              }}
            >
              Ver campaña en Onda
            </a>
          </div>
        </div>
        <div className="card pf-box">
          <h2>{goods ? 'Cuándo reponer' : 'Capacidad del piloto'}</h2>
          <p>
            {p.vendor} · {p.units} {goods ? 'unidades' : 'cupos'} iniciales
          </p>
          <progress max={p.units} value={t.remaining} />
          <p>
            Ventas en unidades · {t.sold} de {p.units}
          </p>
          {goods && (
            <>
              <h3>Ventas diarias simuladas</h3>
              <div className="pf-tabs">
                {[1, 4, 8].map((n) => (
                  <button key={n} aria-pressed={pace === n} onClick={() => setPace(n)}>
                    {n} por día
                  </button>
                ))}
              </div>
              <div className="pf-callout">
                <b>
                  <PackageCheck size={18} />
                  {forecast.order
                    ? 'Cotizá ' + forecast.order + ' unidades'
                    : 'Tenés stock para ' + forecast.days + ' días'}
                </b>
                <p>
                  {forecast.order
                    ? 'Quedan ' +
                      forecast.days +
                      ' días de cobertura. La sugerencia cubre una semana adicional y respeta el mínimo estimado.'
                    : 'Pedí una nueva cotización al llegar a ' + forecast.target + ' unidades.'}{' '}
                  Calculamos {p.leadDays} días de plazo y 3 de reserva.
                </p>
              </div>
              <a
                href={
                  '/?' +
                  new URLSearchParams({
                    suppliers: p.ideaId,
                    quotes: '1',
                    ...(hosted ? { example: '1' } : {}),
                    ...(forecast.order
                      ? {
                          reorder: String(forecast.order),
                          vendor: p.vendor,
                          price: String(p.price),
                          example: '1',
                        }
                      : {}),
                  })
                }
              >
                {forecast.order
                  ? 'Simular cotizaciones de reposición'
                  : hosted
                    ? 'Simular cotizaciones'
                    : 'Revisar cotizaciones'}{' '}
                <ArrowUpRight size={15} />
              </a>
            </>
          )}
          <h3>Caja del piloto</h3>
          <p>
            {money(t.cash)} después de la compra inicial y los gastos.{' '}
            {t.payback === null
              ? 'El lote no cubre la inversión.'
              : t.sold < t.payback
                ? 'Faltan ' + (t.payback - t.sold) + ' ventas para recuperar la inversión.'
                : 'Ya recuperaste la inversión en esta simulación.'}
          </p>
          <UnitCosts plan={p} />
        </div>
      </div>
      <div className="pf-actions">
        <a href={'/?pilot=' + p.ideaId}>Repetir con otra tienda</a>
        {goods && <Export saved={proof?.url} plan={p} />}
      </div>
    </Frame>
  )
}
function Shops() {
  const list = savedShops()
  return (
    <Frame>
      <div className="pf-title">
        <div>
          <h1>Mis tiendas</h1>
          <p>
            {hosted
              ? 'Las tiendas, los pedidos y el stock de prueba viven solo en este navegador.'
              : 'Tiendas locales abiertas en este navegador. Todos los pedidos son de prueba.'}
          </p>
        </div>
        <a className="primary" href={demo}>
          Nueva demo <ArrowRight size={17} />
        </a>
      </div>
      <div className="card pf-shops">
        {!list.length && <p>Elegí una idea en el radar o probá la demo para crear tu primera tienda.</p>}
        {list.map((s) => (
          <div key={s.id}>
            <div>
              <h3>
                {s.brand} · {s.title}
              </h3>
              <small>
                {money(s.price)} · {new Date(s.created).toLocaleString('es-AR')}
              </small>
            </div>
            <a href={'/?store=' + s.id}>Ver tienda</a>
            <a href={dashboardPath(s.id)}>
              Ver resultados <ArrowRight size={15} />
            </a>
          </div>
        ))}
      </div>
    </Frame>
  )
}
async function get<T>(path: string): Promise<T> {
  const r = await ondaRequest(path)
  if (!r.ok) throw new Error('La idea no está en el radar local.')
  return r.json()
}
async function resolvePage() {
  if (params.has('tiendas')) return <Shops />
  const id = params.get('store') ?? params.get('sales')
  if (id !== null) {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw Error('El enlace de tienda no es válido.')
    const s = await loadShop('/' + id)
    rememberShop(s)
    const o = await get<Opportunity>('/api/supply/' + s.plan.ideaId + '/idea')
    document.title = s.plan.listing.brand + ' · ' + s.plan.listing.title
    if (params.has('sales')) return <Sales shop={s} o={o} />
    const tagged = params.get('utm_source') === s.plan.channel && params.get('utm_campaign') === s.plan.ideaId
    const medium = params.get('utm_medium')
    const attributed =
      tagged && params.get('utm_content') === s.id && (medium === 'ugc' || medium === 'paid_social')
    return (
      <Storefront
        shop={s}
        o={o}
        tagged={attributed || (tagged && !medium && !params.has('utm_content'))}
        medium={attributed ? medium : undefined}
      />
    )
  }
  const idea = params.get('pilot') ?? flagship
  if (!/^[a-f0-9]{12}$/.test(idea)) throw Error('Elegí una idea válida en el radar.')
  const url = '/api/supply/' + idea
  const [o, supply] = await Promise.all([get<Opportunity>(url + '/idea'), get<SupplyState>(url)])
  if (params.has('pick') && !fromSelection(params))
    throw Error('La selección venció. Volvé a elegir una oferta desde Proveedores.')
  return <Builder o={o} offers={supply.offers} links={supply.links} />
}
function App() {
  const [page, set] = useState<ReactNode>(
    params.has('store') ? (
      <Loading variant="store" />
    ) : (
      <Frame step={params.has('sales') ? 6 : params.has('tiendas') ? undefined : 0}>
        <Loading variant={params.has('sales') ? 'results' : params.has('tiendas') ? 'rows' : 'builder'} />
      </Frame>
    ),
  )
  useEffect(() => {
    document.title = 'Onda · Tiendas de prueba'
    resolvePage()
      .then(set)
      .catch((e) =>
        set(
          <Frame>
            <div className="card pf-box">
              <h2>No se pudo abrir esta demo</h2>
              <p>{e.message}</p>
              <a href={demo}>Empezar otra demo</a>
            </div>
          </Frame>,
        ),
      )
    // A restored checkout must read fresh inventory and use a new order key.
    function restore(e: PageTransitionEvent) {
      if (e.persisted) location.reload()
    }
    window.addEventListener('pageshow', restore)
    return () => window.removeEventListener('pageshow', restore)
  }, [])
  return page
}
createRoot(document.getElementById('root')!).render(<App />)
