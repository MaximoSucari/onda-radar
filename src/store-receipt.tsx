import { api as ondaRequest } from './api.ts'
import { useEffect, useState } from 'react'
import { ArrowUpRight, CheckCircle2, ChevronRight, LockKeyhole, Store } from 'lucide-react'
import { type PilotPlan, type PilotShop, money, shopProduct } from './commerce.ts'
import type { StoreProduct } from './shop-export-csv.ts'
import { Modal } from './ui.tsx'
import { hosted } from './hosted.ts'
import { CatalogImage } from './store-visuals.tsx'
import './store-receipt.css'

type Proof = {
  status?: 'ACTIVE' | 'DRAFT'
  product: StoreProduct
  checkedAt: string
  units: number
  images: number
  url: string
}
function asDate(stamp: string) {
  return new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(stamp))
}
export function useShopProof(plan: PilotPlan, enabled: boolean) {
  const [proof, set] = useState<Proof>()
  useEffect(() => {
    if (hosted || !enabled) return
    let active = true
    function read() {
      ondaRequest('/api/store-proof/' + plan.ideaId, { cache: 'no-store' })
        .then((r) => r.json())
        .then((r: Proof) => {
          if (
            active &&
            /^https:\/\/admin\.shopify\.com\/store\/[a-z0-9-]+\/products\/\d+$/.test(r.url) &&
            r.product?.sku === plan.listing.sku &&
            Number.isFinite(Date.parse(r.checkedAt))
          )
            set(r)
        })
        .catch(() => {})
    }
    read()
    window.addEventListener('focus', read)
    window.addEventListener('onda:shopify-saved', read)
    return () => {
      active = false
      window.removeEventListener('focus', read)
      window.removeEventListener('onda:shopify-saved', read)
    }
  }, [enabled, plan.ideaId, plan.listing.sku])
  return !hosted && enabled && proof?.product.sku === plan.listing.sku ? proof : undefined
}
export function ShopProof({ plan, proof }: { plan: PilotPlan; proof?: Proof }) {
  if (hosted || !proof) return null
  const product = shopProduct(plan)
  const same =
    proof.product.title === product.title &&
    proof.product.description === product.description &&
    proof.product.price === product.price &&
    proof.units === plan.units
  return (
    <a className="receipt-shop" target="_blank" rel="noreferrer" href={proof.url}>
      <span className="receipt-icon">
        <CheckCircle2 size={19} />
      </span>
      <span>
        <b>Shopify · {proof.status === 'ACTIVE' ? 'Producto activo' : 'Borrador verificado'}</b>
        <small>
          {proof.images} imágenes · {money(proof.product.price)} · {proof.units} unidades
        </small>
        <small>
          {proof.status === 'ACTIVE'
            ? 'Última verificación'
            : same
              ? 'Sin publicar'
              : 'La simulación difiere del borrador'}{' '}
          · {asDate(proof.checkedAt)}
        </small>
      </span>
      <strong>
        Abrir <ArrowUpRight size={15} />
      </strong>
    </a>
  )
}
export function EngineReceipt({ shop: s }: { shop: PilotShop }) {
  const [open, show] = useState(false)
  const c = s.catalog
  if (!c) return null
  const unit = s.plan.minLot ? 'unidades' : 'cupos'
  return (
    <>
      <button className="receipt-engine" onClick={() => show(true)}>
        <CatalogImage placement="badge" ideaId={s.plan.ideaId} src={c.images[0]} alt="" />
        <span>
          <b>{hosted ? 'Tienda privada en este navegador' : 'Vendure · Tienda privada'}</b>
          <small>
            {money(c.price)} · {c.available} {unit} · {c.images.length} imágenes
          </small>
        </span>
        <ChevronRight size={18} />
      </button>
      {open && (
        <Modal title={hosted ? 'Producto de prueba' : 'Producto en Vendure'} close={() => show(false)}>
          <section className="receipt-card">
            <h3>
              <Store size={18} /> {s.plan.listing.brand}{' '}
              <span>
                <LockKeyhole size={13} />
                Sin publicar
              </span>
            </h3>
            <div className="receipt-gallery">
              {c.images.map((src, i) => (
                <CatalogImage
                  placement="gallery"
                  key={src}
                  ideaId={s.plan.ideaId}
                  detail={i === 1}
                  src={src}
                  alt={c.title + ' · ' + (i + 1)}
                />
              ))}
            </div>
            <h2>{c.title}</h2>
            <p>{c.description}</p>
            <dl>
              <div>
                <dt>Precio</dt>
                <dd>{money(c.price)}</dd>
              </div>
              <div>
                <dt>
                  {s.plan.minLot ? 'Stock' : 'Capacidad'}
                  {hosted ? ' de prueba' : ''}
                </dt>
                <dd>
                  {c.available} de {s.plan.units} {unit}
                </dd>
              </div>
              <div>
                <dt>SKU</dt>
                <dd>{c.sku}</dd>
              </div>
              {!hosted && (
                <div>
                  <dt>Producto / variante</dt>
                  <dd>
                    #{c.productId} / #{c.variantId}
                  </dd>
                </div>
              )}
            </dl>
            <p>
              {hosted
                ? 'La ficha y el stock de prueba se guardan en este navegador. Los pedidos de la demo no modifican inventario real.'
                : 'Producto y variante desactivados en Vendure. Los pedidos de prueba solo descuentan inventario local.'}
            </p>
            {!hosted && <small>Canal de prueba {c.channel}</small>}
          </section>
        </Modal>
      )}
    </>
  )
}
