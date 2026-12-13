import { useState } from 'react'
import { ArrowRight, ChevronDown, Clapperboard, FlaskConical } from 'lucide-react'
import { money, type PilotPlan, type PilotShop } from './commerce.ts'
import {
  adBudgets,
  costPerThousand,
  mediaLabels,
  orderAttribution,
  organicImpressionsPerVideo,
  projectDemand,
  sensitivities,
  type DemandScenario,
  type Sensitivity,
} from './demand.ts'
import './demand.css'

const number = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 2 })
const dollars = (n: number | null) => (n === null ? '—' : money(n))
const orders = (n: number) => number(n) + (n === 1 ? ' pedido' : ' pedidos')
const cases = { low: 'Bajo', base: 'Base', high: 'Alto' }

function Assumptions({ plan }: { plan: PilotPlan }) {
  const [performance, setPerformance] = useState<Sensitivity>('base')
  const { organicCtr, paidCtr, conversion } = sensitivities[performance]
  const f = projectDemand(plan, performance)
  return (
    <div className="dm-assumptions">
      <p>
        El brief de campaña propone un video por creador. Con permiso de uso, la marca podría probar los
        videos en su cuenta y convertir en anuncio el que genere más ventas.
      </p>
      <div className="dm-lead">
        <b>Conversión y rendimiento</b>
        <span>Compará con la proyección base</span>
      </div>
      <div className="dm-switch" role="group" aria-label="Explorar rendimiento">
        {(Object.keys(cases) as Sensitivity[]).map((k) => (
          <button type="button" key={k} aria-pressed={performance === k} onClick={() => setPerformance(k)}>
            {cases[k]} · {sensitivities[k].conversion} %
          </button>
        ))}
      </div>
      <div aria-live="polite">
        <dl>
          <div>
            <dt>
              Producción · {plan.creators} × {money(plan.fee)}
            </dt>
            <dd>{money(f.production)}</dd>
          </div>
          <div>
            <dt>UGC · {number(organicImpressionsPerVideo)} impresiones por video</dt>
            <dd>{number(f.organicImpressions)}</dd>
          </div>
          <div>
            <dt>UGC · Tasa de clics del {number(organicCtr)} %</dt>
            <dd>{number(f.organicClicks)} clics</dd>
          </div>
          {f.spend > 0 && (
            <>
              <div>
                <dt>Ads · {money(costPerThousand)} por mil impresiones</dt>
                <dd>{number(f.paidImpressions)} impresiones</dd>
              </div>
              <div>
                <dt>Ads · CTR del {number(paidCtr)} %</dt>
                <dd>{number(f.paidClicks)} clics</dd>
              </div>
              <div>
                <dt>Costo por clic en Ads (CPC)</dt>
                <dd>{dollars(f.cpc)}</dd>
              </div>
            </>
          )}
          <div>
            <dt>Conversión de la tienda · {conversion} %</dt>
            <dd>{orders(f.orders)}</dd>
          </div>
          <div>
            <dt>Producción y pauta</dt>
            <dd>{money(f.totalSpend)}</dd>
          </div>
          <div>
            <dt>Costo por cliente (CAC) con producción</dt>
            <dd>{dollars(f.blendedCac)}</dd>
          </div>
          {f.roas !== null && (
            <div>
              <dt>
                ROAS · {money(f.paidRevenue)} en ventas de Ads / {money(f.spend)}
              </dt>
              <dd>{number(f.roas)}×</dd>
            </div>
          )}
          <div>
            <dt>Facturación proyectada</dt>
            <dd>{money(f.gross)}</dd>
          </div>
          {f.profit !== null && (
            <div>
              <dt>Resultado del piloto</dt>
              <dd>{money(f.profit)}</dd>
            </div>
          )}
        </dl>
        {f.unmet > 0 && (
          <p>
            La demanda supera la capacidad en {orders(f.unmet)}. Se atiende primero al tráfico orgánico y se
            consume toda la pauta.
          </p>
        )}
      </div>
      <p>
        Suponemos una unidad por cliente nuevo. La tienda conserva el escenario base. Esta comparación no
        altera los pedidos de prueba.
        {f.profit !== null &&
          ' Para estimar el resultado, la pauta reemplaza el costo de adquisición previsto por unidad.'}
      </p>
    </div>
  )
}

function Forecast({ plan, results = false }: { plan: PilotPlan; results?: boolean }) {
  const f = projectDemand(plan)
  return (
    <details className="dm-forecast">
      <summary>
        <span className="dm-path">
          <span className="dm-simulation">
            <FlaskConical size={13} />
            {results ? 'Plan simulado' : 'Proyección base'}
          </span>
          <b>{number(f.clicks)} clics</b>
          <ArrowRight size={13} />
          <b>{orders(f.orders)}</b>
          <ArrowRight size={13} />
          <strong>{money(f.gross)}</strong>
        </span>
        <span className="dm-sub">
          <span>
            {f.organicOrders} de UGC + {f.paidOrders} de Ads
            {f.unmet > 0 && ' · ' + f.unmet + (plan.minLot ? ' sin stock' : ' sin cupo')}
          </span>
          <span className="dm-more">
            Supuestos <ChevronDown size={14} />
          </span>
        </span>
      </summary>
      <Assumptions plan={plan} />
    </details>
  )
}

export function DemandPlan({ plan, onChange }: { plan: PilotPlan; onChange: (k: DemandScenario) => void }) {
  const f = projectDemand(plan)
  return (
    <section className="dm dm-plan" aria-label="Producción de contenido y presupuesto de anuncios">
      <div className="dm-production">
        <b>
          <Clapperboard size={16} />
          {plan.creators} {plan.creators === 1 ? 'creador' : 'creadores'} <ArrowRight size={14} />{' '}
          {plan.creators} {plan.creators === 1 ? 'video' : 'videos'} UGC
        </b>
        <span>
          Producción <b>{money(f.production)}</b>
        </span>
      </div>
      <div className="dm-switch" role="group" aria-label="Pauta simulada para los videos UGC">
        {(Object.keys(adBudgets) as DemandScenario[]).map((k) => (
          <button
            type="button"
            key={k}
            aria-pressed={f.scenario === k}
            disabled={!plan.creators && k !== 'ugc'}
            onClick={() => onChange(k)}
          >
            {k === 'ugc' ? (
              'Solo UGC'
            ) : (
              <>
                <span>
                  <span className="dm-wide">UGC + </span>Ads
                </span>{' '}
                {money(adBudgets[k])}
              </>
            )}
          </button>
        ))}
      </div>
      {plan.creators ? (
        <Forecast plan={plan} />
      ) : (
        <small>Elegí al menos un creador en el editor para simular la campaña.</small>
      )}
    </section>
  )
}

export function DemandResults({ shop }: { shop: PilotShop }) {
  const data = orderAttribution(shop.orders)
  return (
    <section className="dm dm-results" aria-label="Atribución de pedidos de prueba">
      <div className="dm-lead">
        <b>Pedidos de prueba por medio</b>
        <span>Facturación</span>
      </div>
      {(Object.keys(data) as (keyof typeof data)[]).map((k) => {
        const item = data[k]
        if (k === 'unknown' && !item.count) return null
        return (
          <div className="dm-source" key={k} data-source={k}>
            <span>{mediaLabels[k]}</span>
            <span className="dm-bar" aria-hidden="true">
              <span
                style={{ width: (shop.orders.length ? (100 * item.count) / shop.orders.length : 0) + '%' }}
              />
            </span>
            <span>{orders(item.count)}</span>
            <b>{money(item.revenue)}</b>
          </div>
        )
      })}
      {data.unknown.count > 0 && <small>Los enlaces anteriores no distinguen tráfico orgánico y pago.</small>}
      {shop.plan.creators > 0 && <Forecast plan={shop.plan} results />}
    </section>
  )
}
