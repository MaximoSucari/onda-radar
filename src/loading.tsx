import type { CSSProperties } from 'react'

const labels = {
  ranking: 'Cargando oportunidades',
  merchant: 'Preparando el producto',
  campaign: 'Preparando la campaña',
  suppliers: 'Cargando proveedores',
  builder: 'Preparando la simulación',
  store: 'Abriendo la tienda',
  results: 'Cargando resultados',
  card: 'Cargando detalles',
  rows: 'Cargando la lista',
}

type Variant = keyof typeof labels
type Size = CSSProperties['width']

export function Skeleton({ width, height }: { width?: Size; height?: Size }) {
  return <span className="ol-bar" style={{ width, height }} aria-hidden="true" />
}

function Lines() {
  return (
    <div className="ol-lines">
      <Skeleton width="35%" />
      <Skeleton width="80%" height={25} />
      <Skeleton />
      <Skeleton width="72%" />
    </div>
  )
}

function Table({ short = false }: { short?: boolean }) {
  return (
    <div className="ol-panel">
      <div className="ol-tools">
        <Skeleton width="32%" height={20} />
        <Skeleton width="18%" height={29} />
      </div>
      {[72, 53, 82, 61, 78, 66, 56, 72].slice(0, short ? 4 : 8).map((width, i) => (
        <div className="ol-row" key={i}>
          <Skeleton />
          <span>
            <Skeleton width={width + '%'} height={14} />
            <Skeleton width="41%" />
          </span>
          <Skeleton />
          <Skeleton />
        </div>
      ))}
    </div>
  )
}

function Panel({ image = false }: { image?: boolean }) {
  return (
    <div className="ol-panel">
      {image && <div className="ol-visual" />}
      <div className="ol-copy">
        <Lines />
        <div className="ol-stats">
          <Skeleton height={68} />
          <Skeleton height={68} />
        </div>
        <Skeleton width="88%" />
        <Skeleton height={43} />
      </div>
    </div>
  )
}

export function Loading({
  variant = 'ranking',
  label = labels[variant],
}: {
  variant?: Variant
  label?: string
}) {
  return (
    <div className={'ol-load ol-' + variant} role="status">
      <span className="ol-sr">{label}</span>
      {variant === 'card' ? (
        <Lines />
      ) : variant === 'rows' ? (
        <Table short />
      ) : variant === 'store' || variant === 'builder' ? (
        <div className="ol-layout">
          <div className="ol-visual" />
          <Panel />
        </div>
      ) : (
        <>
          {variant !== 'ranking' && (
            <div className="ol-head">
              <Lines />
            </div>
          )}
          {variant === 'results' && (
            <div className="ol-stats">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} height={95} />
              ))}
            </div>
          )}
          <div className="ol-layout">
            {variant === 'campaign' ? (
              <Panel />
            ) : variant === 'merchant' ? (
              <Panel image />
            ) : (
              <Table short={variant === 'results'} />
            )}
            <Panel image={variant === 'ranking' || variant === 'campaign'} />
          </div>
        </>
      )}
    </div>
  )
}
