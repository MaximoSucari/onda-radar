import { markets, type Market, type Snapshot } from './catalog.ts'
import { coverage, financials, money, prepare, resolve, type Project, type Ranked } from './engine.ts'
import { External } from './ui.tsx'

export function Comparison({
  row,
  snapshot,
  projects,
}: {
  row: Ranked
  snapshot?: Snapshot
  projects: Project[]
}) {
  const scenarios = (['us', 'ar'] as const).map((market) => {
    const sample = prepare({ ...row, supply: resolve(row.idea[market], snapshot) }, market)
    const existing = projects.find((p) => p.key === sample.key)
    const plan = existing || sample
    const costs = financials(plan.model, plan.supply)
    const coverageNow = coverage(market, snapshot)
    return { plan, costs, coverageNow, market, edited: !!existing }
  })
  const show = (market: Market, n: number) => money(n, market)
  return (
    <>
      <p>
        {row.idea.title} · Cada columna usa la moneda y los supuestos de su mercado. Se usan tus proyectos si
        ya existen.
      </p>
      <div className="compare">
        <div>
          <span>Escenario</span>
          <span>Proveedor</span>
          <span>Precio</span>
          <span>Producto</span>
          <span>Envío y otros</span>
          <span>CAC de pauta</span>
          <span>Contribución</span>
          <span>Margen</span>
          <span>Lote o muestra</span>
        </div>
        {scenarios.map(({ market, plan, costs, edited }) => (
          <div key={market}>
            <span>
              <b>
                {markets[market].flag} {markets[market].code}
              </b>
              <small>{edited ? 'Proyecto' : 'Simulado'}</small>
            </span>
            <span>
              <External href={plan.supply.url}>{plan.supply.name.split(' · ')[0]}</External>
            </span>
            <span>{show(market, plan.model.price)}</span>
            <span>{costs.valid ? show(market, plan.model.cost) : 'A cotizar'}</span>
            <span>{show(market, plan.model.shipping + plan.model.extras)}</span>
            <span>{show(market, plan.model.cac)}</span>
            <span>{costs.valid ? show(market, costs.profit) : '—'}</span>
            <span>
              <strong>{costs.valid ? costs.margin.toFixed(1).replace('.', ',') + '%' : '—'}</strong>
            </span>
            <span>{costs.valid ? costs.lot + ' u.' : '—'}</span>
          </div>
        ))}
      </div>
      <p>
        Los modelos y talles pueden variar. Quedan afuera los costos fijos y los impuestos no cargados.
        Compará con una muestra y una cotización final.
      </p>
      <h3>Cobertura de las diez ideas base</h3>
      {scenarios.map(({ market, coverageNow: c }) => (
        <div key={market} className="stat">
          <span>
            {markets[market].city}
            <br />
            <small>{c.suppliers.join(', ') || 'Faltan datos'}</small>
          </span>
          <strong>
            {c.priced} de {c.total}
          </strong>
        </div>
      ))}
      <p>
        Cuenta bases compatibles con precio y disponibilidad en la última lectura. Un catálogo puede cubrir
        varias ideas. La muestra mide qué podemos consultar y deja abierta la pregunta de cuántos clientes
        comprarían.
      </p>
    </>
  )
}
