import { api as ondaRequest } from './api.ts'
import { campaign, loadPlan, currentBrief, networks } from './campaign.ts'
import { enterStore } from './commerce.ts'
import { hosted } from './hosted.ts'
import { printPattern } from './pattern.ts'
import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Download,
  FileDown,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Store,
  Undo2,
} from 'lucide-react'
import { markets, marine, moda, type Snapshot } from './catalog.ts'
import {
  drafts,
  financials,
  forecast,
  shopifyCSV,
  money,
  review,
  showDate,
  type Model,
  type Project,
} from './engine.ts'
import { Picture, External, Sources, download } from './ui.tsx'
import { editAssumptions, preview, priceOptions, scenarios, type Scenario } from './assumptions.ts'
import './assumptions.css'

type FieldProps = {
  label: string
  value: number
  change: (v: number) => void
  whole?: boolean
  min?: number
  suggested?: boolean
}
function NumberField({ label, value, change, whole = false, min = 0, suggested }: FieldProps) {
  return (
    <label>
      {label}
      <input
        type="number"
        data-suggested={suggested || undefined}
        aria-description={suggested ? 'Valor sugerido para la simulación. Podés editarlo.' : undefined}
        onFocus={suggested ? (e) => e.currentTarget.select() : undefined}
        min={min}
        step={whole ? 1 : 0.01}
        max={1e9}
        value={value || ''}
        placeholder="0"
        onChange={(e) => {
          const n = Math.max(min, Math.min(1e9, Number(e.target.value)))
          change(whole ? Math.round(n) : n)
        }}
      />
    </label>
  )
}
function downloadPrint(id: string) {
  download(id + '.svg', printPattern(id)!, 'image/svg+xml')
}

export function Workspace({
  project,
  back,
  snapshot,
  save,
  onSuppliers,
  onCampaign,
}: {
  project: Project
  back: () => void
  snapshot?: Snapshot
  save: (patch: (current: Model) => Model) => void
  onSuppliers?: () => void
  onCampaign?: () => void
}) {
  const [plan] = useState(() => loadPlan(project.idea.id))
  const production = plan.creators * plan.fee
  const { scenario, values, model } = preview(project, production)
  const p = { ...project, model }
  const { idea, supply, market, model: m } = p
  const business = idea.business
  const usBusiness = business && market === 'us'
  const showCampaign = usBusiness && onCampaign
  const canVerify = values.cost === undefined && values.capacity === undefined && values.lot === undefined
  const operation = m.mode === 'operation' ? business : undefined
  const software = operation?.kind === 'Software'
  const tabs = operation
    ? ['Costos', 'Operación', 'Campaña', 'Oferta']
    : ['Costos', 'Proveedores', 'Campaña', 'Stock', 'Tienda']
  const [tab, setTab] = useState(0)
  const [priorPrice, setPriorPrice] = useState<number | null>(null)
  const [status, setStatus] = useState('')
  const [exportError, setExportError] = useState('')
  const [syncing, setSyncing] = useState(false)
  const update = (data: Partial<Model>) => {
    if ('price' in data) setPriorPrice(null)
    save((current) => (usBusiness ? editAssumptions(current, scenario, data) : { ...current, ...data }))
  }
  const chooseScenario = (choice: Scenario | null) => save((current) => editAssumptions(current, choice))
  const f = financials(m, supply),
    stock = forecast(m, supply),
    packet = drafts(p),
    ratings = review(m, supply)
  const local = business ? { ...markets.us, city: markets.us.name } : markets[market],
    cash = (value: number) => money(value, market)
  const alt = business
    ? null
    : market === 'us' &&
        idea.category === 'Bikinis' &&
        supply.url !== moda.url &&
        !supply.name.startsWith('La Moda')
      ? moda
      : market === 'ar' && idea.id === 'argollas'
        ? marine
        : null
  const fresh = supply.key ? snapshot?.prices[supply.key] : undefined
  const highest = supply.match === 'base' ? (fresh ?? supply.live)?.max : undefined
  const prices = business && usBusiness && (
    <>
      <div className="pilot-toolbar">
        <strong>Precio de prueba en USD</strong>
        {priorPrice !== null && (
          <button onClick={() => update({ price: priorPrice })}>
            <Undo2 size={14} />
            Deshacer precio
          </button>
        )}
      </div>
      <div className="pilot-choices" role="group" aria-label="Precios de prueba">
        {priceOptions(business.price).map((value) => (
          <button
            key={value}
            aria-pressed={m.price === value}
            onClick={() => {
              if (m.price === value) return
              update({ price: value })
              setPriorPrice(priorPrice ?? m.price)
            }}
          >
            {cash(value)}
          </button>
        ))}
      </div>
    </>
  )
  const field = (
    label: string,
    key:
      | 'price'
      | 'cost'
      | 'shipping'
      | 'extras'
      | 'cac'
      | 'fixed'
      | 'overhead'
      | 'lot'
      | 'leadDays'
      | 'safety'
      | 'stock'
      | 'capacity'
      | 'incoming',
    whole = false,
  ) => (
    <NumberField
      label={label}
      value={m[key] ?? 0}
      suggested={Object.hasOwn(values, key)}
      whole={whole}
      min={key === 'lot' ? 1 : 0}
      change={(value) =>
        update({
          [key]: value,
          ...(key === 'stock' ? { reported: 'Stock editado manualmente' } : {}),
          ...(key === 'cost' || key === 'lot' || key === 'capacity' ? { validated: false } : {}),
        })
      }
    />
  )
  const exportPlan = () => {
    const body = {
      ...p,
      ...packet,
      ...(business && showCampaign
        ? {
            creator: campaign(business, plan).brief,
            campaign: {
              ...campaign(business, plan),
              status: 'draft',
              simulatedProduction: production,
              simulatedCreators: plan.creators,
            },
            ads: plan.platforms.map((channel) => ({
              channel: networks[channel],
              status: 'DRAFT',
              copy: currentBrief(business, plan).hook,
              utm: 'utm_source=' + channel + '&utm_medium=paid_social&utm_campaign=' + p.key,
            })),
          }
        : {}),
      ...(operation
        ? {
            shopify: undefined,
            forecast: undefined,
            model: {
              price: m.price,
              cost: m.cost,
              extras: m.extras,
              cac: m.cac,
              fixed: m.fixed,
              overhead: m.overhead,
              capacity: m.capacity,
              mode: m.mode,
              validated: m.validated,
              rights: m.rights,
              quality: m.quality,
              clips: m.clips,
            },
          }
        : {}),
      currentCatalog: fresh ?? null,
      draftOnly: true,
      exportedAt: new Date(),
      ...(scenario
        ? {
            simulation: {
              scenario,
              suggestedValues: values,
              warning:
                'Supuestos de prueba sin verificar. No equivalen a cotizaciones, ventas ni stock confirmado.',
            },
          }
        : {}),
      warning: operation
        ? 'Borrador interno. Revisar capacidad, derechos, costos e impuestos antes de usar.'
        : 'Borrador interno. Revisar proveedor, derechos, costos e impuestos antes de usar.',
    }
    download(
      p.key + '.json',
      JSON.stringify(body, (k, v) => (k === 'pattern' ? undefined : v), 2),
    )
  }
  function exportProduct() {
    try {
      download(p.key + '-' + local.code + '.csv', shopifyCSV(p), 'text/csv;charset=utf-8')
      setExportError('')
    } catch (error) {
      setExportError((error as Error).message)
    }
  }
  async function sync() {
    setSyncing(true)
    setStatus('')
    try {
      const res = await ondaRequest('/api/shopify?sku=' + encodeURIComponent(m.sku))
      if (!res.ok) throw new Error()
      const result = await res.json()
      if (!result.found) {
        setStatus('No se encontró ese SKU.')
        return
      }
      if (result.stock === undefined && !result.unitsByWeek) {
        setStatus('El SKU no tiene stock rastreado ni historial accesible.')
        return
      }
      save((current) => {
        if (current.sku !== m.sku || current.sales !== m.sales || current.stock !== m.stock) return current
        return {
          ...(usBusiness
            ? editAssumptions(current, preview({ ...project, model: current }).scenario)
            : current),
          stock: result.stock ?? 0,
          sales: result.unitsByWeek ?? [0, 0, 0, 0],
          incomplete: !result.unitsByWeek || result.stock === undefined,
          reported:
            (result.unitsByWeek ? 'Ventas de Shopify' : 'Faltan ventas') +
            ' · ' +
            (result.stock !== undefined ? 'Stock de Shopify' : 'Falta el stock'),
        }
      })
      setStatus('Lectura completada. Revisá la procedencia de cada dato.')
    } catch {
      setStatus('No se pudo consultar Shopify. Revisá el SKU y los permisos.')
    } finally {
      setSyncing(false)
    }
  }
  return (
    <>
      <button className="back" onClick={back}>
        <ArrowLeft size={16} />
        Proyectos
      </button>
      <div className="page-head project-head">
        <div className="product">
          <Picture idea={idea} />
          <div>
            <h1>{idea.title}</h1>
            <p>
              {local.city} · {local.code} · {hosted ? 'Simulación en este navegador' : 'Borrador local'}
            </p>
          </div>
        </div>
        <div className="project-tools">
          <button className="button" onClick={exportPlan}>
            <Download size={16} />
            Descargar plan
          </button>
          {usBusiness && (
            <button className="primary" onClick={() => enterStore(business.id, undefined, true)}>
              <Store size={16} />
              Crear tienda
            </button>
          )}
        </div>
      </div>
      <div className="workspace">
        <section className="card">
          <div className="switches tabs">
            {tabs.map((t, i) => (
              <button key={t} aria-pressed={tab === i} onClick={() => setTab(i)}>
                {t}
              </button>
            ))}
          </div>
          <div className="pad body">
            {onSuppliers && (tab === 0 || tab === 1) && (
              <div className="supply-project">
                <button className="button" onClick={onSuppliers}>
                  Comparar proveedores
                </button>
                {!supply.url.includes('www.google.com/search') && (
                  <span>
                    Simulación con <External href={supply.url}>{supply.name}</External>
                  </span>
                )}
              </div>
            )}
            {usBusiness && tab !== 2 && (
              <div className="pilot-scenarios">
                <div className="pilot-toolbar">
                  <strong>
                    <Sparkles size={15} />
                    Simulación en USD
                  </strong>
                  {scenario && (
                    <button onClick={() => chooseScenario(null)}>
                      <Undo2 size={14} />
                      Volver a mis datos
                    </button>
                  )}
                </div>
                <div className="pilot-choices" role="group" aria-label="Escenario de costos">
                  {scenarios.map((name) => (
                    <button key={name} aria-pressed={name === scenario} onClick={() => chooseScenario(name)}>
                      {name}
                    </button>
                  ))}
                </div>
                <div className="pilot-result" role="status">
                  {scenario ? (
                    <>
                      <b>{f.valid ? cash(f.profit) + ' por venta' : 'Costo pendiente'}</b>
                      {f.valid && <span>{f.margin.toFixed(1).replace('.', ',')}% de margen</span>}
                      {operation ? (
                        !!m.capacity && (
                          <span>
                            {m.capacity} {software ? 'altas' : 'servicios'} por semana
                          </span>
                        )
                      ) : (
                        <span>{m.mode === 'pod' ? 'Bajo demanda' : 'Lote de ' + m.lot + ' u.'}</span>
                      )}
                    </>
                  ) : (
                    <b>Solo tus datos</b>
                  )}
                </div>
                <small>
                  {scenario
                    ? 'Los campos azules son sugerencias. Si los editás, conservamos tu valor en todos los escenarios.'
                    : 'Elegí un escenario para completar los campos vacíos con estimaciones.'}
                </small>
              </div>
            )}
            {!hosted &&
              supply.key &&
              supply.match === 'base' &&
              snapshot &&
              (!fresh?.available || fresh.value !== supply.cost) && (
                <p className="warn">
                  {!fresh
                    ? 'El precio no se pudo actualizar.'
                    : !fresh.available
                      ? 'Sin stock en el último catálogo.'
                      : 'El precio de catálogo cambió a ' + cash(fresh.value) + '.'}{' '}
                  El plan conserva tus supuestos. Confirmá la disponibilidad antes de avanzar.
                </p>
              )}
            {tab === 0 && (
              <>
                <h2>¿Cuánto queda por venta?</h2>
                <p>
                  {business ? (
                    <>
                      Precio inicial sugerido de USD {business.price.toLocaleString('es-AR')}. Los campos
                      vacíos cuentan como cero.
                    </>
                  ) : (
                    <>
                      Un pedido de una unidad. Ajustá los supuestos en {local.code}. El precio de prueba, el
                      costo de captar un cliente (CAC) y los gastos son ejemplos editables.
                    </>
                  )}
                </p>
                <div className="fields">
                  {field('Precio de prueba', 'price')}
                  {field(
                    software
                      ? 'Infraestructura y uso por cliente'
                      : operation
                        ? 'Tiempo y materiales por servicio'
                        : 'Costo del producto',
                    'cost',
                  )}
                  {!operation && field('Envío por venta', 'shipping')}
                  {field(operation ? 'Cobro y otros por venta' : 'Cobro, cambios y otros', 'extras')}
                  {field('CAC de pauta', 'cac')}
                  {field('Producción de videos · total', 'fixed')}
                  {field('Plataformas y otros fijos', 'overhead')}
                  {market === 'us' && !business && (
                    <div className="fee">
                      <External href="https://sideshift.app/plans/brands">SideShift Starter</External>
                      <button className="link" onClick={() => update({ overhead: 299 })}>
                        Simular un mes por USD 299
                      </button>
                    </div>
                  )}
                </div>
                {business ? (
                  <p>
                    {scenario
                      ? 'Costos ilustrativos. Verificá importes, impuestos y comisiones antes de decidir.'
                      : 'Cargá tus costos o elegí una simulación.'}{' '}
                    <External href="https://sideshift.app/plans/brands">Ver planes de SideShift</External>
                  </p>
                ) : (
                  <div className="hint">
                    {supply.match === 'base' && supply.cost ? (
                      <>
                        <External href={supply.url}>{supply.name}</External> · desde {cash(supply.cost)}{' '}
                        {supply.live
                          ? 'según catálogo del ' + showDate(supply.live.when)
                          : 'según referencia guardada'}
                        . {supply.note}
                        {fresh && fresh.available && fresh.value !== m.cost && (
                          <button
                            className="link"
                            onClick={() => update({ cost: fresh.value, validated: false })}
                          >
                            Usar precio actual de {cash(fresh.value)}
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        Falta cotizar el modelo. {supply.note} Cargá un costo para calcular la contribución.
                      </>
                    )}
                  </div>
                )}
                {!business && (
                  <p>
                    Para estimar la contribución restamos producto, envío, otros gastos y CAC. Faltan gastos
                    generales e impuestos que no hayas incluido. El gasto fijo se recupera con el margen de
                    varias ventas.
                  </p>
                )}
                {f.valid && (
                  <div className="stat">
                    CAC máximo antes de gastos fijos<strong>{cash(f.before)}</strong>
                  </div>
                )}
                {f.valid && (
                  <div className="stat">
                    {operation ? 'Ventas' : 'Pedidos'} para cubrir costos fijos
                    <strong>{f.breakeven ?? 'Sin equilibrio'}</strong>
                  </div>
                )}
                {f.valid && highest !== undefined && highest > m.cost && (
                  <div className="hint">
                    <strong>Probá el talle más caro</strong>
                    <p>
                      Si el producto cuesta {cash(highest)}, con los mismos gastos quedan{' '}
                      {cash(f.profit + m.cost - highest)} por venta antes de cubrir los costos fijos.
                    </p>
                    <button className="link" onClick={() => update({ cost: highest, validated: false })}>
                      Usar {cash(highest)} como costo
                    </button>
                  </div>
                )}
              </>
            )}
            {tab === 1 && operation && (
              <>
                <h2>{software ? 'Herramientas y soporte' : 'Recursos y capacidad'}</h2>
                <p>{operation.offer}</p>
                <div className="hint">
                  <External href={supply.url}>{supply.name}</External>
                  <p>{operation.sourcing}</p>
                  <p>{supply.note}</p>
                </div>
                <div className="fields">
                  {field(
                    software
                      ? 'Altas que podés atender por semana'
                      : 'Servicios que podés prestar por semana',
                    'capacity',
                    true,
                  )}
                  {field(software ? 'Costo por cliente' : 'Costo por servicio', 'cost')}
                </div>
                <div className="stat">
                  Costo variable con capacidad completa
                  <strong>
                    {m.capacity && m.cost ? cash(m.capacity * (m.cost + m.extras)) : 'Por estimar'}
                  </strong>
                </div>
                <p>
                  Esta cifra cubre la operación y el cobro. La demanda y el costo de captar clientes se
                  evalúan por separado.
                </p>
                <h3>Prueba operativa</h3>
                <p>{operation.pilot}</p>
                <p>{operation.risk}</p>
                <label className="check">
                  <input
                    type="checkbox"
                    disabled={!m.capacity || !m.cost || !canVerify}
                    checked={m.validated}
                    onChange={(e) => update({ validated: e.target.checked })}
                  />
                  {software
                    ? 'Probé el flujo con datos de ejemplo y verifiqué costos, límites y capacidad de soporte.'
                    : 'Verifiqué el tiempo por servicio, la capacidad semanal y el costo de la prestación.'}
                </label>
                {!canVerify && <p>Ingresá el costo y la capacidad que verificaste para poder confirmar.</p>}
                <h3>Consulta para un posible colaborador</h3>
                <p>Contacto pendiente de verificar · Sin enviar</p>
                <div className="copy">
                  <strong>{packet.request.subject}</strong>
                  <p>{packet.request.body}</p>
                </div>
              </>
            )}
            {tab === 1 && !operation && (
              <>
                <h2>Abastecimiento en {business ? 'Estados Unidos' : local.city}</h2>
                <div className="hint">
                  <External href={supply.url}>{supply.name}</External>
                  {business && <p>{business.sourcing} · Pendiente de cotización en firme.</p>}
                  <p>{supply.note}</p>
                  {supply.cost && (
                    <strong>
                      {supply.match === 'similar' ? 'Solo referencia · ' : ''}
                      {cash(supply.cost)}
                      {supply.live?.max && supply.live.max !== supply.cost
                        ? ' – ' + cash(supply.live.max)
                        : ''}{' '}
                      · {supply.live ? 'Registro del ' + showDate(supply.live.when) : 'Referencia guardada'}
                    </strong>
                  )}
                  {fresh && (
                    <p>
                      {showDate(fresh.when)} · {fresh.available ? 'Disponibilidad informada' : 'Sin stock'}
                      {fresh.count !== undefined ? ' · ' + fresh.count + ' variantes en EE. UU.' : ''}.{' '}
                      {fresh.available && fresh.variant}
                    </p>
                  )}
                </div>
                {alt && (
                  <p>
                    Otra opción a investigar · <External href={alt.url}>{alt.name}</External> {alt.note}
                  </p>
                )}
                <div className="fields">
                  <label>
                    Modalidad
                    <select
                      value={m.mode}
                      onChange={(e) => update({ mode: e.target.value as Model['mode'], validated: false })}
                    >
                      <option value="stock">Compra de lote</option>
                      <option value="pod">Bajo demanda</option>
                    </select>
                  </label>
                  {field(m.mode === 'pod' ? 'Muestras' : 'Unidades del primer lote', 'lot', true)}
                </div>
                <div className="stat">
                  Costo de producto sin envío<strong>{m.cost ? cash(f.lotCost) : 'A cotizar'}</strong>
                </div>
                {!f.enough && (
                  <p className="warn">El lote no alcanza el mínimo publicado de {cash(supply.minimum!)}.</p>
                )}
                <label className="check">
                  <input
                    type="checkbox"
                    disabled={Boolean(usBusiness && (!canVerify || !m.cost))}
                    checked={m.validated}
                    onChange={(e) => update({ validated: e.target.checked })}
                  />
                  Verifiqué muestra, precio, mínimo y condiciones de entrega.
                </label>
                {usBusiness && (!canVerify || !m.cost) && (
                  <p>Ingresá el costo y el lote que verificaste para poder confirmar.</p>
                )}
                <h3>Consulta sugerida</h3>
                <p>Contacto pendiente de verificar · Sin enviar</p>
                <div className="copy">
                  <strong>{packet.request.subject}</strong>
                  <p>{packet.request.body}</p>
                </div>
                {!business && printPattern(idea.id) && (
                  <>
                    <p>
                      Esta estampa vectorial es un punto de partida. Ajustá escala y encuadre en la plantilla
                      del proveedor.
                    </p>
                    <button className="button" onClick={() => downloadPrint(idea.id)}>
                      <FileDown size={16} />
                      Descargar estampa SVG
                    </button>
                  </>
                )}
              </>
            )}
            {tab === 2 && showCampaign && (
              <>
                <h2>Campaña con creadores</h2>
                <p>
                  Ya tenés una propuesta de contenido y presupuesto para esta idea. Podés usar las sugerencias
                  o ajustar el borrador.
                </p>
                <button className="primary" onClick={showCampaign}>
                  {hosted ? 'Preparar brief para SideShift' : 'Preparar campaña en SideShift'}{' '}
                  <ArrowRight size={16} />
                </button>
              </>
            )}
            {tab === 2 && !showCampaign && (
              <>
                <h2>Campaña con creadores</h2>
                <p>
                  Brief para dos videos · {cash(m.fixed)} de producción simulada. Sin contratación ni pauta
                  activa.
                </p>
                <div className="copy">{packet.creator}</div>
                <h3>Control de marca</h3>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={m.quality}
                    onChange={(e) => update({ quality: e.target.checked })}
                  />
                  {operation
                    ? 'Revisé la demostración, la privacidad de los datos, la identificación de la colaboración y las afirmaciones de ambas piezas.'
                    : 'Revisé que ambas piezas muestren la muestra real, aclaren la colaboración y usen afirmaciones verificables.'}
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={m.rights}
                    onChange={(e) => update({ rights: e.target.checked })}
                  />
                  Tengo autorización de uso en pauta para ambas piezas y su música.
                </label>
                <h3>Resultados por pieza</h3>
                <p>
                  {operation
                    ? 'Contá una sola vez a cada cliente que pagó. Excluí las consultas, las demos y las pruebas gratis.'
                    : 'Después de habilitar las ventas, usá pedidos pagos atribuidos a cada pieza una sola vez. No cuentes altas en la lista.'}{' '}
                  Al variar el canal, la prueba evalúa la combinación de video y plataforma. Se divide el
                  costo fijo en dos. La regla exige al menos cinco {operation ? 'clientes pagos' : 'pedidos'}{' '}
                  por pieza para recomendar otra prueba.
                </p>
                {packet.ads.map((ad, i) => (
                  <div className="clip" key={ad.channel}>
                    <strong>
                      {i ? 'B' : 'A'} · {ad.channel}
                    </strong>
                    <p>{ad.copy}</p>
                    <code>{ad.utm}</code>
                    <div className="fields">
                      {(['spend', 'orders'] as const).map((k) => (
                        <NumberField
                          key={k}
                          label={k === 'spend' ? 'Gasto en pauta' : operation ? 'Clientes pagos' : 'Pedidos'}
                          value={m.clips[i][k]}
                          whole={k === 'orders'}
                          change={(v) =>
                            update({ clips: m.clips.map((c, j) => (i === j ? { ...c, [k]: v } : c)) })
                          }
                        />
                      ))}
                    </div>
                    <small>
                      CAC {ratings[i].cac === null ? '—' : cash(ratings[i].cac!)} · Contribución neta{' '}
                      {f.valid ? cash(ratings[i].net!) : '—'}
                    </small>
                    <h4>{ratings[i].result}</h4>
                  </div>
                ))}
              </>
            )}
            {tab === 3 && operation && packet.offer && (
              <>
                <h2>Oferta para el piloto</h2>
                <p>{operation.customer}</p>
                {prices}
                <div className="card preview">
                  <Picture large idea={idea} />
                  <div className="pad" lang="en">
                    <h2>{packet.offer.title}</h2>
                    <p>{packet.offer.description}</p>
                    <strong>USD {m.price.toLocaleString('en-US')}</strong>
                    <p>{packet.offer.callToAction}</p>
                  </div>
                </div>
                <h3>Antes de ofrecerlo</h3>
                <p>
                  {software
                    ? 'Definí qué incluye el acceso, cuánto dura la prueba y cómo cancelar. Verificá los permisos para usar datos de clientes.'
                    : 'Definí el alcance, los horarios disponibles, la duración y las condiciones para reprogramar.'}
                </p>
                <p>
                  {m.capacity
                    ? 'Capacidad semanal estimada de ' + m.capacity + (software ? ' altas.' : ' servicios.')
                    : 'Falta definir la capacidad semanal en Operación.'}
                </p>
                <button
                  className="button"
                  onClick={() =>
                    download(
                      p.key + '-oferta.json',
                      JSON.stringify(
                        {
                          ...packet.offer,
                          ...(values.capacity !== undefined ? { capacitySource: 'SIMULATION' } : {}),
                        },
                        null,
                        2,
                      ),
                    )
                  }
                >
                  <Download size={16} />
                  Descargar oferta JSON
                </button>
                <p>La oferta queda como borrador. No se publica ni se habilitan cobros.</p>
              </>
            )}
            {tab === 3 && !operation && (
              <>
                <h2>Demanda y reposición</h2>
                {usBusiness && m.incomplete && scenario && m.mode === 'stock' && (
                  <div className="pilot-lot">
                    <strong>Primer lote de prueba</strong>
                    <p>
                      {m.lot} unidades · {m.cost ? cash(f.lotCost) + ' en producto' : 'Costo por confirmar'} ·{' '}
                      {m.leadDays} días de entrega.
                    </p>
                    <small>
                      El lote propuesto queda separado del stock disponible. Para activar el pronóstico hacen
                      falta ventas verificadas.
                    </small>
                  </div>
                )}
                <p>
                  {m.reported} · Cuatro semanas, desde la más antigua. El pronóstico les da pesos de 10%, 20%,
                  30% y 40% respectivamente.
                </p>
                <div className="fields four">
                  {m.sales.map((s, i) => (
                    <NumberField
                      key={i}
                      label={'Semana ' + (i + 1)}
                      value={s}
                      whole
                      change={(v) =>
                        update({
                          sales: m.sales.map((x, j) => (j === i ? v : x)),
                          reported: 'Ventas editadas manualmente',
                        })
                      }
                    />
                  ))}
                </div>
                {!m.incomplete && (
                  <div className="bars">
                    {m.sales.map((s, i) => (
                      <div key={i}>
                        <span
                          style={{ height: 3 + (65 * s) / Math.max(...m.sales, stock.weekly, 1) + 'px' }}
                        />
                        <small>S{i + 1}</small>
                      </div>
                    ))}
                    <div>
                      <span
                        style={{
                          height: 3 + (65 * stock.weekly) / Math.max(...m.sales, stock.weekly, 1) + 'px',
                        }}
                      />
                      <small>Próxima</small>
                    </div>
                  </div>
                )}
                <div className="fields">
                  {field('Stock disponible', 'stock', true)}
                  {field('Unidades en camino', 'incoming', true)}
                  {field('Plazo de entrega · días', 'leadDays', true)}
                  {field('Reserva · días', 'safety', true)}
                </div>
                {m.incomplete ? (
                  <div className="warn">
                    Pronóstico pausado. Completá y verificá las cuatro semanas y el stock del SKU. Los ceros
                    de campos sin sincronizar son marcadores.
                    <br />
                    <button
                      className="button"
                      onClick={() => update({ incomplete: false, reported: 'Datos confirmados manualmente' })}
                    >
                      Confirmar datos manuales
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="stat">
                      Demanda semanal estimada<strong>{stock.weekly.toFixed(1)} u.</strong>
                    </div>
                    <div className="stat">
                      Cobertura actual
                      <strong>
                        {stock.cover === null ? 'Sin ventas' : stock.cover.toFixed(1) + ' días'}
                      </strong>
                    </div>
                    <div className="hint">
                      {m.mode === 'pod' ? (
                        'Producción bajo demanda. Confirmá plazos por variante. No se sugiere reponer inventario.'
                      ) : (
                        <>
                          Con {stock.position} unidades entre disponibles y en camino, el punto de reposición
                          es {stock.point}.{' '}
                          <strong>
                            {stock.reorder
                              ? 'Simulación de reposición de ' + stock.reorder + ' unidades.'
                              : 'No reponer por ahora.'}
                          </strong>{' '}
                          El cálculo cubre entrega, reserva y siete días más. Confirmá mínimos y stock antes
                          de ordenar.
                        </>
                      )}
                    </div>
                  </>
                )}
                <h3>{hosted ? 'Datos de la simulación' : 'Leer desde Shopify'}</h3>
                <label>
                  SKU de la variante
                  <input
                    disabled={syncing}
                    value={m.sku}
                    onChange={(e) => {
                      setStatus('')
                      update({
                        sku: e.target.value,
                        incomplete: true,
                        reported: 'SKU cambiado. Revisá los datos anteriores.',
                      })
                    }}
                  />
                </label>
                {hosted ? (
                  <p>
                    Usá ventas y stock de prueba. Para sincronizar con Shopify hace falta una tienda conectada
                    al servidor.
                  </p>
                ) : snapshot?.shopify ? (
                  <button className="button" disabled={syncing || !m.sku.trim()} onClick={sync}>
                    <RefreshCw size={15} />
                    Importar ventas y stock
                  </button>
                ) : (
                  <p>Conectá Shopify en el servidor para importar ventas y stock.</p>
                )}
                <p role="status">{status}</p>
              </>
            )}
            {tab === 4 && (
              <>
                <h2>Ficha de tienda</h2>
                <p>
                  Vista previa para {local.city}. La publicación queda pendiente de validar el producto y las
                  condiciones de compra.
                </p>
                {prices}
                <div className="card preview">
                  <Picture large idea={idea} />
                  <div className="pad">
                    <small>Imagen conceptual · No usar como foto del proveedor</small>
                    <h2>{packet.shopify.title}</h2>
                    <p>{packet.shopify.description}</p>
                    <strong>
                      {local.code} {cash(m.price)}
                    </strong>
                  </div>
                </div>
                <div className="stat">
                  SKU de prueba<strong>{m.sku}</strong>
                </div>
                <button className="button" disabled={!m.price} onClick={exportProduct}>
                  <Download size={16} />
                  CSV para Shopify
                </button>{' '}
                <button
                  className="button"
                  onClick={() => download(p.key + '-ficha.json', JSON.stringify(packet.shopify, null, 2))}
                >
                  <Download size={16} />
                  Descargar ficha JSON
                </button>
                <p>
                  El CSV usa el estado draft con publicación desactivada. Usalo para crear un producto nuevo
                  en una tienda en {local.code}, sin sobrescribir productos existentes. Completá{' '}
                  {business ? 'variantes' : 'talles'}, fotos, stock y condiciones antes de publicar.
                </p>
                {exportError && <p role="alert">{exportError}</p>}
                <p>La app no publica el producto ni crea una lista de espera pública.</p>
              </>
            )}
            {tab < tabs.length - 1 && !(tab === 2 && showCampaign) && (
              <button className="primary next" onClick={() => setTab(tab + 1)}>
                {tabs[tab + 1]} <ArrowRight size={16} />
              </button>
            )}
          </div>
        </section>
        <aside>
          <section className="card pad summary">
            <small>Contribución por venta</small>
            <h2 className={f.profit < 0 && f.valid ? 'negative' : ''}>
              {f.valid ? local.code + ' ' + cash(f.profit).replace(/\$\s*/, '') : 'Sin estimar'}
            </h2>
            <div className="stat">
              Precio<strong>{cash(m.price)}</strong>
            </div>
            <div className="stat">
              {software ? 'Uso por cliente' : operation ? 'Prestación' : 'Producto'}
              <strong>{m.cost ? cash(m.cost) : operation ? 'Por estimar' : 'A cotizar'}</strong>
            </div>
            <div className="stat">
              {operation ? 'Cobro y otros' : 'Envío y otros'}
              <strong>{cash(m.shipping + m.extras)}</strong>
            </div>
            <div className="stat">
              Captación<strong>{cash(m.cac)}</strong>
            </div>
            <div className="stat">
              Margen estimado
              <strong className={f.valid && f.profit > 0 ? 'green' : ''}>
                {f.valid ? f.margin.toFixed(1).replace('.', ',') + '%' : '—'}
              </strong>
            </div>
            <div className="hint">
              <ShieldCheck size={18} />
              Simulación local. No se realizan compras, pagos ni envíos.
            </div>
          </section>
          <section className="card pad">
            <h3>Prueba en {local.city}</h3>
            <p className="market-note">{packet.experiment.hypothesis}</p>
            {business && <p className="market-note">{business.risk}</p>}
            {packet.experiment.source && (
              <External href={packet.experiment.source}>
                {business ? 'Ver señal de origen' : 'Contexto local'}
              </External>
            )}
          </section>
          <section className="card pad">
            <h3>Señales al crear el plan</h3>
            <Sources items={p.evidence} />
          </section>
        </aside>
      </div>
    </>
  )
}
