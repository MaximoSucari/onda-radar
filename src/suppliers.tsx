import { marketEntry } from './markets.ts'
import { api as ondaRequest } from './api.ts'
import { Quotes } from './quote-panel.tsx'
import { hosted } from './hosted.ts'
import { useState, useEffect, useRef } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Check,
  ChevronDown,
  Download,
  RefreshCw,
  SlidersHorizontal,
  Store,
  Warehouse,
} from 'lucide-react'
import {
  assumptions,
  compare,
  supplierStatus,
  type Inputs,
  type Vendor,
  type Estimate,
  type SupplyState,
  type SupplierLink,
  type Key,
} from './supply.ts'
import { download, External } from './ui.tsx'
import { loadPlan } from './campaign.ts'
import { enterStore } from './commerce.ts'
import type { Listing } from '../server/shop-catalog.ts'
import type { Opportunity } from './research.ts'
import './supply.css'

const count = (n: number) => n.toLocaleString('es-AR')
const usd = (n: number) => 'USD ' + n.toLocaleString('es-AR', { maximumFractionDigits: 4 })
const percent = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' %'
const shortDate = (s: string) => s.split('-').reverse().join('/')
const checkDate = (link: SupplierLink) => new Date(link.checkedAt).toLocaleDateString('es-AR')
const podHint =
  'El cálculo supone una compra por lote. Para envío directo, poné el flete de entrada en cero y ajustá el envío por venta. Confirmá personalización y preparación.'
const segment = {
  production: 'Producción',
  dispatch: 'Despacho',
  delivery: 'Entrega',
  access: 'Activación',
  unknown: 'Por confirmar',
}
const kind = { finished: 'Producto', component: 'Componente', monthly: 'Plan mensual', once: 'Equipo' }
const duration = (v: Vendor) =>
  v.daysMin !== null && v.daysMax !== null && v.stage !== 'unknown'
    ? (v.daysMin === v.daysMax ? String(v.daysMax) : v.daysMin + '–' + v.daysMax) +
      (v.daysMax === 1 ? ' día hábil' : ' días hábiles')
    : v.lead
const unit = (v: Vendor) =>
  v.basis === 'monthly' ? 'mes' : v.pack > 1 ? 'pack de ' + count(v.pack) : 'unidad'
const minQty = (v: Vendor) =>
  v.minimum === null
    ? 'Por confirmar'
    : count(v.minimum) +
      (v.basis === 'monthly' ? ' plan' : v.pack === 1 ? ' u.' : v.minimum === 1 ? ' pack' : ' packs')
const minimum = (v: Vendor) =>
  v.minimumUsd
    ? [v.minimum !== null ? minQty(v) : '', usd(v.minimumUsd)].filter(Boolean).join(' · ')
    : minQty(v)
const marketplace = (v: Vendor) => {
  const domain = new URL(v.url).hostname.replace(/^www\./, '')
  return (
    {
      'thomasnet.com': 'Thomasnet',
      'faire.com': 'Faire',
      'apps.shopify.com': 'Shopify App Store',
      'aws.amazon.com': 'AWS Marketplace',
    } as Record<string, string>
  )[domain]
}
const rowId = (v: Vendor) => v.url + '|' + v.vendor
const fieldLabels: Record<Key, string> = {
  sales: 'Ventas previstas',
  price: 'Precio de venta',
  extra: 'Armado y faltantes por venta',
  shipping: 'Envío al cliente por venta',
  processing: 'Cobro y otros por venta',
  cac: 'Publicidad por venta',
  production: 'Videos de creadores',
  overhead: 'Otros fijos del mes',
  freight: 'Flete de entrada sin cotizar',
  setup: 'Preparación sin cotizar',
}
const fallback: SupplyState = { offers: [], running: false }
export function useSupply(id: string, auto: boolean) {
  const [state, setState] = useState<{ id: string; data: SupplyState }>()
  const [request, refresh] = useState(0)
  const pending = useRef('')
  useEffect(() => {
    if (!id) return
    let cancelled = false
    let timer: number | undefined
    async function get(action: 'start' | 'read' | 'refresh') {
      try {
        const r = await ondaRequest(
          '/api/supply/' + encodeURIComponent(id) + (action === 'refresh' ? '?refresh=1' : ''),
          action === 'read' ? {} : { method: 'POST', headers: { 'x-onda-supply': '1' } },
        )
        if (!r.ok) throw new Error()
        const data: SupplyState = await r.json()
        if (cancelled) return
        setState({ id, data })
        if (data.running) timer = window.setTimeout(() => void get('read'), 2000)
      } catch {
        if (!cancelled)
          setState((prev) => ({
            id,
            data: {
              ...(prev?.id === id ? prev.data : fallback),
              running: false,
              error: 'No se pudo leer la comparación. Revisá la conexión y volvé a intentar.',
            },
          }))
      }
    }
    void get(pending.current === id ? 'refresh' : auto ? 'start' : 'read')
    pending.current = ''
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [id, auto, request])
  return {
    state: state?.id === id ? state.data : { ...fallback, running: !!id },
    update: () => {
      setState((prev) => ({
        id,
        data: { ...(prev?.id === id ? prev.data : fallback), running: true, error: undefined },
      }))
      pending.current = id
      refresh((n) => n + 1)
    },
  }
}
function defaults(o: Opportunity) {
  const plan = loadPlan(o.id)
  return assumptions(o, plan.creators * plan.fee)
}
export function SupplySummary({ o, state, open }: { o: Opportunity; state: SupplyState; open: () => void }) {
  const a = defaults(o)
  const rows = compare(state.offers, a, state.links)
  const top = rows[0]
  return (
    <button className="supply-summary" onClick={open}>
      <Warehouse size={21} />
      <span>
        Comparar proveedores{' '}
        <small>
          {top?.result
            ? `${rows.length} opciones · ${percent(top.result.margin)} de margen estimado con ${a.sales} ventas`
            : state.running
              ? hosted
                ? 'Cargando precios y plazos…'
                : 'Buscando precios y plazos…'
              : 'Costos, mínimos y rentabilidad en EE. UU.'}
        </small>
      </span>
      {state.running ? <RefreshCw size={16} className="supply-spin" /> : <ArrowRight size={18} />}
    </button>
  )
}
function report(o: Opportunity, a: Inputs, rows: ReturnType<typeof compare>, links: SupplyState['links']) {
  return [
    '# Proveedores en EE. UU. · ' + o.title,
    o.offer,
    o.pricing,
    '## Simulación del primer mes en USD',
    ...Object.entries(a).map(
      ([k, v]) =>
        '- ' +
        (k === 'extra' && o.kind !== 'Producto' ? 'Operación por venta' : fieldLabels[k as Key]) +
        ' · ' +
        v,
    ),
    'Los importes de flete y preparación supuestos solo aplican si falta una tarifa. Los faltantes de producto solo aplican a componentes.',
    'Se priorizan las fichas con precio y enlace accesible, luego la caja estimada. Ganancia antes de impuestos = ventas menos desembolsos del mes más inventario sobrante al costo. Falta confirmar tarifas, disponibilidad y capacidad con cada proveedor.',
    ...(rows.some((row) => row.v.pod) ? [podHint] : []),
    ...rows.map(({ v, result: r }) =>
      [
        '## [' + v.vendor + '](' + v.url + ') · ' + v.checked,
        supplierStatus(links?.[v.url]) + (links?.[v.url] ? ' · ' + checkDate(links[v.url]) : ''),
        v.us + ' · ' + v.item + ' · ' + kind[v.basis],
        v.note,
        'Mínimo ' + minimum(v) + ' · ' + v.lead,
        'Precios publicados por ' +
          unit(v) +
          ' · ' +
          (v.tiers.map((t) => count(t.from) + '+ a ' + usd(t.price)).join(', ') || 'Sin precio'),
        ...(r
          ? [
              'Compra de ' +
                r.packages +
                ' × ' +
                usd(r.rate) +
                ' · Flete ' +
                usd(r.freight) +
                (v.freight === null ? ' estimado' : '') +
                ' · Preparación ' +
                usd(r.setup) +
                (v.setup === null ? ' estimada' : ''),
              'Pago al proveedor ' +
                usd(r.purchase) +
                ' · Ingresos ' +
                usd(r.revenue) +
                ' · Desembolsos ' +
                usd(r.outlay),
              'Caja ' +
                usd(r.cash) +
                ' · Inventario ' +
                usd(r.inventory) +
                ' · Resultado ' +
                usd(r.profit) +
                ' · Margen ' +
                percent(r.margin),
              'Recuperación del desembolso · ' +
                (r.breakeven === null ? 'No se alcanza con esta compra' : r.breakeven + ' ventas'),
            ]
          : ['Falta cotizar']),
        ...v.sources.map((s, i) => '[Referencia ' + (i + 1) + '](' + s + ') · ' + supplierStatus(links?.[s])),
      ].join('\n\n'),
    ),
  ].join('\n\n')
}

type Props = {
  o: Opportunity
  state: SupplyState
  update: () => void
  back: () => void
  campaign: () => void
  apply: (v: Vendor, a: Inputs) => void
  locked?: boolean
  exists: boolean
  previous?: import('./engine.ts').Project['comparison']
}
export function Suppliers({ o, state, update, back, campaign, apply, locked, exists, previous }: Props) {
  const goods = o.kind === 'Producto'
  const [reorder] = useState(() => {
    const query = new URLSearchParams(location.search)
    const sales = Number(query.get('reorder'))
    const price = Number(query.get('price'))
    if (
      goods &&
      query.get('suppliers') === o.id &&
      Number.isInteger(sales) &&
      sales > 0 &&
      sales <= 1000000 &&
      price > 0 &&
      price <= 1000000
    )
      return { sales, price, vendor: query.get('vendor') }
  })
  const [inbox, setInbox] = useState(() => new URLSearchParams(location.search).get('quotes') === '1')
  function switchQuotes(open: boolean) {
    setInbox(open)
    const url = new URL(location.href)
    if (open) url.searchParams.set('quotes', '1')
    else {
      url.searchParams.delete('quotes')
      url.searchParams.delete('example')
    }
    history.replaceState(null, '', url.pathname + url.search)
  }
  const base = defaults(o)
  const [patch, change] = useState<Partial<Inputs>>(() => {
    if (reorder) return { sales: reorder.sales, price: reorder.price }
    if (!previous) return {}
    const input: Partial<Inputs> = { ...previous.input }
    if (input.cac === Math.round(previous.input.price * 18) / 100) delete input.cac
    if (input.processing === Math.round(30 + previous.input.price * 3) / 100) delete input.processing
    return input
  })
  const [selected, select] = useState(!reorder && previous ? previous.url + '|' + previous.vendor : '')
  const [storeError, setStoreError] = useState(false)
  const [editing, setEditing] = useState<{ key: Key; text: string }>()
  const a = { ...base, ...patch }
  if (patch.price !== undefined) {
    if (patch.cac === undefined) a.cac = Math.round(a.price * 18) / 100
    if (patch.processing === undefined) a.processing = Math.round(30 + a.price * 3) / 100
  }
  const rows = compare(state.offers, a, state.links)
  const best = rows[0]
  const choice =
    rows.find((x) => (selected ? rowId(x.v) === selected : x.v.vendor === reorder?.vendor)) ?? best
  const r = choice?.result
  const v = choice?.v
  const pod = rows.some((row) => row.v.pod)
  const quantities = goods ? (pod ? [1, 25, 100, 250] : [25, 100, 250]) : [10, 25, 100]
  const accessible = rows.filter((row) => state.links?.[row.v.url]?.status === 'ok')
  const alternative = accessible.find((row) => row.v !== v)?.v
  const link = state.links?.[v?.url]
  const highestCash = Math.max(...rows.map((x) => x.result?.cash ?? -Infinity))
  const listing = v && <ListingAction v={v} link={link} alternative={alternative} select={select} />
  function field(k: Key) {
    const min = k === 'sales' ? 1 : k === 'price' ? 0.01 : 0
    const label = k === 'extra' && !goods ? 'Operación por venta' : fieldLabels[k]
    return (
      <label key={k}>
        {label}
        <input
          type="number"
          min={min}
          max={1000000}
          step={k === 'sales' ? 1 : 0.01}
          value={editing?.key === k ? editing.text : a[k]}
          onBlur={() => setEditing(undefined)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setEditing({ key: k, text: e.currentTarget.value })
            if (!e.currentTarget.value) return
            const value = Math.min(1000000, Math.max(min, Number(e.currentTarget.value) || 0))
            const n = k === 'sales' ? Math.round(value) : Math.round(value * 100) / 100
            const next = { ...patch, [k]: n }
            change(next)
          }}
        />
      </label>
    )
  }
  return (
    <div className="supply">
      <div className="supply-top">
        <button onClick={back}>
          <ArrowLeft size={16} />
          Volver
        </button>
        <span>Estados Unidos · USD{hosted && (inbox ? ' · Simulación' : ' · Costos estimados')}</span>
        {!hosted && (
          <button onClick={update} disabled={state.running}>
            <RefreshCw className={state.running ? 'supply-spin' : ''} size={15} />
            {state.running
              ? 'Buscando en la web…'
              : marketEntry(o.id) && !rows.length
                ? 'Buscar proveedores'
                : 'Actualizar precios'}
          </button>
        )}
        {!inbox && (
          <button
            disabled={!rows.length}
            onClick={() =>
              download('proveedores-' + o.id + '.md', report(o, a, rows, state.links), 'text/markdown')
            }
          >
            <Download size={15} />
            Descargar
          </button>
        )}
      </div>
      <div className="supply-heading">
        <div>
          <h1>Proveedores y rentabilidad</h1>
          <p>
            {o.title} · {o.pricing}
          </p>
        </div>
        <button className="button" onClick={campaign}>
          Preparar campaña <ArrowRight size={16} />
        </button>
      </div>
      <div className="rfq-switch">
        <button aria-pressed={!inbox} onClick={() => switchQuotes(false)}>
          Precios publicados
        </button>
        <button aria-pressed={inbox} onClick={() => switchQuotes(true)}>
          {hosted ? 'Simular cotizaciones' : 'Pedir y comparar cotizaciones'}
        </button>
      </div>
      <section className="supply-inputs card">
        <div className="supply-tools">
          <div>
            <b>
              {reorder ? 'Reposición sugerida · ' + reorder.sales + ' unidades' : 'Ventas del primer mes'}
            </b>
            <div className="supply-pills">
              {quantities.map((n) => (
                <button key={n} aria-pressed={n === a.sales} onClick={() => change({ ...patch, sales: n })}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          {field('sales')}
          {field('price')}
          <button
            className="supply-reset"
            onClick={() => {
              change({})
              select('')
            }}
          >
            Restablecer
          </button>
        </div>
        <details>
          <summary>
            <SlidersHorizontal size={15} />
            Ajustar costos estimados <ChevronDown size={15} />
          </summary>
          <div className="supply-fields">
            {(
              [
                'extra',
                ...(goods ? ['shipping'] : []),
                'processing',
                'cac',
                'production',
                'overhead',
                'freight',
                'setup',
              ] as Key[]
            ).map(field)}
          </div>
          <p>
            Importes en USD. El flete y la preparación estimados se usan solo cuando faltan datos.{' '}
            {goods
              ? 'El armado se suma si el proveedor vende un componente.'
              : 'La operación incluye trabajo y consumo por venta. Revisá que el plan cubra el volumen.'}{' '}
            El cobro parte de 3 % + USD 0,30 y la publicidad de 18 % del precio. Los videos toman el
            presupuesto de la campaña. Podés cambiar cada supuesto.
            {pod && ' ' + podHint}
          </p>
        </details>
      </section>
      {hosted && inbox && !rows.length ? (
        <p className="card rfq-empty" role="status">
          {state.running
            ? 'Cargando proveedores…'
            : 'Esta idea no tiene proveedores guardados para la simulación.'}
        </p>
      ) : inbox ? (
        <Quotes {...{ o, a, selected: v, apply, locked }} vendors={rows.map((row) => row.v)} />
      ) : (
        <>
          {goods && !hosted && <Samples id={o.id} />}
          {!hosted && state.running && (
            <div role="status" className="supply-progress">
              <RefreshCw className="supply-spin" size={16} />
              <span>
                {state.domains?.length
                  ? 'El agente revisó ' +
                    state.domains.length +
                    ' sitios · ' +
                    state.domains.slice(-3).join(' · ')
                  : 'Buscando proveedores y verificando precios en sus fichas públicas…'}
              </span>
            </div>
          )}
          {state.error && (
            <p role="alert" className="warn">
              {state.error} {rows.length > 0 && 'Se conservan las ofertas anteriores.'}
            </p>
          )}
          {!rows.length ? (
            <div className="card empty" role="status">
              <Boxes />
              <h2>{state.running ? 'Revisando fichas de proveedores…' : 'Sin tarifas verificables'}</h2>
              <p>
                {hosted
                  ? 'Esta demo compara los precios guardados. Para consultar nuevos proveedores se necesita el servidor.'
                  : state.running
                    ? 'Podés seguir usando el radar mientras buscamos precios, mínimos y plazos.'
                    : 'Probá actualizar la búsqueda para esta idea.'}
              </p>
            </div>
          ) : (
            <div className="supply-grid">
              <section className="card supply-list">
                <div className="supply-intro">
                  <h2>
                    {rows.length} {rows.length === 1 ? 'proveedor' : 'proveedores'}{' '}
                    {goods ? 'en EE. UU.' : 'de herramientas'}
                  </h2>
                  <p>
                    Primero las opciones con precio y ficha accesible. Dentro de cada grupo ordenamos por caja
                    estimada.
                  </p>
                  <small>
                    {state.links
                      ? `${accessible.length} de ${rows.length} fichas accesibles en la última revisión. `
                      : ''}
                    {pod ? 'Impresión bajo demanda. ' : ''}
                    Las tarifas son de referencia.{' '}
                    {state.updated
                      ? 'Última consulta el ' +
                        new Date(state.updated).toLocaleString('es-AR', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        }) +
                        '.'
                      : ''}
                  </small>
                </div>
                <div className="supply-cols supply-labels">
                  <span>Proveedor</span>
                  <span>Precio</span>
                  <span>Mínimo</span>
                  <span>Plazo</span>
                  <span>Caja</span>
                </div>
                {rows.map(({ v: item, result: est }, i) => (
                  <div key={rowId(item)} className={'supply-row' + (item === v ? ' selected' : '')}>
                    <button
                      className="supply-cols"
                      aria-pressed={item === v}
                      onClick={() => select(rowId(item))}
                    >
                      <span>
                        <strong>{item.vendor}</strong>
                        <small>
                          {i === 0 &&
                          est &&
                          est.cash === highestCash &&
                          rows.filter((x) => x.result).length > 1
                            ? est.cash >= 0
                              ? 'Mayor caja'
                              : 'Menor déficit'
                            : (marketplace(item) ?? (item.pod ? 'Bajo demanda' : kind[item.basis]))}
                        </small>
                        {state.links && (
                          <span className="supplier-status" data-status={state.links[item.url]?.status}>
                            {supplierStatus(state.links[item.url])}
                          </span>
                        )}
                      </span>
                      <span data-label="Precio">
                        {est ? usd(est.rate) : 'A cotizar'}
                        <small>por {unit(item)}</small>
                      </span>
                      <span data-label="Mínimo">
                        {minimum(item)}
                        {item.minimum === null && item.tiers.length > 0 && (
                          <small>Precio desde {count(item.tiers[0].from)}</small>
                        )}
                      </span>
                      <span data-label="Plazo">
                        {duration(item)}
                        {item.stage !== 'unknown' && <small>{segment[item.stage]}</small>}
                      </span>
                      <span data-label="Caja" className={est && est.cash < 0 ? 'supply-loss' : ''}>
                        {est ? usd(est.cash) : '—'}
                        <small>{est ? percent(est.margin) + ' margen' : 'Sin precio'}</small>
                      </span>
                    </button>
                  </div>
                ))}
                <Offer v={v} r={r} links={state.links} />
                {!!state.domains?.length && !state.running && (
                  <details className="supply-sources">
                    <summary>Ver los {state.domains.length} sitios consultados en la última búsqueda</summary>
                    <p>{state.domains.join(' · ')}</p>
                  </details>
                )}
                <p className="supply-footer">
                  {goods
                    ? 'El plazo de producción o despacho excluye el tránsito. '
                    : 'El cálculo cubre un mes de la herramienta o la compra del equipo. '}
                  Los precios publicados están sujetos a disponibilidad. Confirmá mínimos, costos y plazos
                  antes de comprar.
                </p>
              </section>
              {r && v ? (
                <aside className="card supply-result" aria-live="polite">
                  <div className="supply-focus">
                    <small>Resultado estimado · Mes 1</small>
                    <h2>{v.vendor}</h2>
                    <strong className={r.profit < 0 ? 'supply-loss' : ''}>{usd(r.profit)}</strong>
                    <span>{percent(r.margin)} de margen antes de impuestos</span>
                  </div>
                  {listing}
                  <div className="supply-math">
                    <p>
                      Ingresos · {count(a.sales)} ventas <b>{usd(r.revenue)}</b>
                    </p>
                    <p>
                      Compra con flete y preparación <b>− {usd(r.purchase)}</b>
                    </p>
                    {(v.freight === null || v.setup === null) && (
                      <div className="supply-assumed">
                        Incluye{' '}
                        {[
                          v.freight === null && usd(r.freight) + ' de flete',
                          v.setup === null && usd(r.setup) + ' de preparación',
                        ]
                          .filter(Boolean)
                          .join(' y ')}{' '}
                        sin cotizar.
                      </div>
                    )}
                    <p>
                      {goods ? 'Armado, envío y cobro' : 'Operación y cobro'}{' '}
                      <b>− {usd(Math.round((r.extra + a.shipping + a.processing) * a.sales * 100) / 100)}</b>
                    </p>
                    <p>
                      Publicidad y videos{' '}
                      <b>− {usd(Math.round((a.cac * a.sales + a.production) * 100) / 100)}</b>
                    </p>
                    <p>
                      Otros costos fijos <b>− {usd(a.overhead)}</b>
                    </p>
                    <p className="supply-total">
                      Caja al cierre <b className={r.cash < 0 ? 'supply-loss' : ''}>{usd(r.cash)}</b>
                    </p>
                    {r.goods && (
                      <p>
                        Inventario restante al costo <b>+ {usd(r.inventory)}</b>
                      </p>
                    )}
                    <div className="supply-insight">
                      <strong>{usd(r.perSale)} por venta antes de costos fijos.</strong>
                      <br />
                      <b>
                        {r.breakeven === null
                          ? 'La compra no se recupera con este lote'
                          : `Recuperación estimada con ${count(r.breakeven)} ventas`}
                      </b>
                      <br />
                      {v.pod
                        ? podHint
                        : r.goods
                          ? `El lote permite armar ${count(r.capacity!)} ventas. La ganancia incluye el inventario restante al costo.`
                          : 'Se asume capacidad suficiente durante el primer mes. Falta validar los límites del plan.'}
                    </div>
                    <button
                      className="primary"
                      onClick={() => setStoreError(!enterStore(o.id, { offer: v, inputs: a }))}
                    >
                      <Store size={17} />
                      {marketEntry(o.id)
                        ? 'Preparar en Shopify con este precio'
                        : 'Crear tienda con estos costos'}
                    </button>
                    {storeError && (
                      <p role="alert">
                        No se pudo guardar la selección. Habilitá el almacenamiento del navegador e intentá de
                        nuevo.
                      </p>
                    )}
                    {locked ? (
                      <p>El proyecto ya tiene costos validados.</p>
                    ) : (
                      <button className="button" onClick={() => apply(v, a)}>
                        <Check size={17} />
                        {exists ? 'Actualizar costos del proyecto' : 'Crear proyecto con estos costos'}
                      </button>
                    )}
                    {!locked && (
                      <small>
                        {exists ? 'Reemplaza la simulación de costos. ' : ''}Solo guarda una estimación local.
                        No realiza pedidos.
                      </small>
                    )}
                  </div>
                </aside>
              ) : (
                <aside className="card supply-result">
                  <div className="supply-intro">Sin tarifa pública para calcular el margen.</div>
                  {listing}
                </aside>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
function ListingAction({
  v,
  link,
  alternative,
  select,
}: {
  v: Vendor
  link?: SupplierLink
  alternative?: Vendor
  select: (id: string) => void
}) {
  const open = link?.status === 'ok'
  return (
    <div className="supplier-action">
      <div>
        <External href={v.url}>{open ? 'Ver ficha del proveedor' : 'Probar en el navegador'}</External>
        {link && <time dateTime={link.checkedAt}>{checkDate(link)}</time>}
      </div>
      {!open && (
        <p>
          {link?.status === 'blocked'
            ? 'El sitio restringió la consulta automática.'
            : 'No pudimos confirmar el enlace.'}{' '}
          Verificá el precio antes de decidir.
        </p>
      )}
      {!open && alternative && (
        <button type="button" onClick={() => select(rowId(alternative))}>
          Ver alternativa · {alternative.vendor}
          <ArrowRight size={14} />
        </button>
      )}
    </div>
  )
}
function Offer({ v, r, links }: { v: Vendor; r: Estimate | null; links: SupplyState['links'] }) {
  const amounts = (value: number | null, n: number) => usd(value ?? n) + (value === null ? ' (supuesto)' : '')
  return (
    <div className="supply-offer">
      <h3>
        {v.vendor} · {v.item}
      </h3>
      <p>
        {v.us} · Tarifa de referencia del {shortDate(v.checked)}
      </p>
      {r && (
        <div className="supply-order">
          <b>
            {count(r.packages)} × {usd(r.rate)} = {usd(r.subtotal)}
          </b>
          <span>
            Flete {amounts(v.freight, r.freight)} · Preparación {amounts(v.setup, r.setup)}
          </span>
          {r.goods && (
            <span>
              {count(r.quantity)} piezas compradas · {count(v.perSale)} por venta ·{' '}
              {usd(Math.round(r.stockCost * 10000) / 10000)} por venta con flete
            </span>
          )}
          {v.basis === 'component' && (
            <span>Componente · Se suman {usd(r.extra)} de armado y faltantes por venta.</span>
          )}
          {v.minimum === null && (
            <span>Se usa la primera escala disponible como referencia para el pedido mínimo.</span>
          )}
        </div>
      )}
      <p>
        {v.lead} {v.note}
      </p>
      {v.tiers.length > 1 && (
        <div className="supply-rates">
          {v.tiers.map((t) => (
            <span key={t.from}>
              {count(t.from)}+ · {usd(t.price)}
            </span>
          ))}
        </div>
      )}
      {!!v.sources.length && (
        <div className="supply-links">
          {v.sources.map((s, i) => (
            <External key={i} href={s}>
              Referencia {i + 1}
              {links?.[s]?.status === 'ok' ? '' : ' · ' + supplierStatus(links?.[s])}
            </External>
          ))}
        </div>
      )}
    </div>
  )
}

function Samples({ id }: { id: string }) {
  const [data, set] = useState<{ items: Listing[]; query: string }>()
  const [loading, wait] = useState(false)
  const [failed, fail] = useState(false)
  useEffect(() => {
    if (!data) return
    const expire = window.setTimeout(() => set(undefined), 9 * 60000)
    return () => clearTimeout(expire)
  }, [data])
  async function search() {
    wait(true)
    fail(false)
    set(undefined)
    try {
      const result = await ondaRequest('/api/supply/' + id + '/samples', {
        method: 'POST',
        headers: { 'x-onda-supply': '1' },
      })
      if (!result.ok) throw new Error()
      set(await result.json())
    } catch {
      fail(true)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="card sample-list">
      <div>
        <Boxes size={21} />
        <div>
          <h3>Muestras en tiendas de EE. UU.</h3>
          <p>
            Shopify Catalog · Tiendas con envíos desde EE. UU. a Miami, FL 33101. Los precios minoristas
            quedan fuera del cálculo mayorista.
          </p>
        </div>
        <button className="outline" disabled={loading} onClick={() => void search()}>
          {loading ? 'Consultando Shopify…' : data ? 'Volver a buscar' : 'Buscar en Shopify'}
          <ArrowRight size={15} />
        </button>
      </div>
      {failed && <p role="alert">Shopify no pudo completar la búsqueda. Intentá de nuevo en unos minutos.</p>}
      {data && (
        <>
          <p role="status">
            {data.items.length ? data.items.length + ' resultados para ' : 'Sin muestras disponibles para '}“
            {data.query}”
          </p>
          <ul>
            {data.items.map((i) => (
              <li key={i.url}>
                <small>{i.seller}</small>
                <External href={i.url}>{i.title}</External>
                <b>{i.price === null ? 'Consultar precio' : usd(i.price)}</b>
                <small>Entrega {i.delivery ? 'estimada del ' + i.delivery : 'por confirmar'}</small>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
