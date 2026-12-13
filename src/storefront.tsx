import { useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleCheck,
  FlaskConical,
  LockKeyhole,
  Minus,
  Plus,
  ShoppingBag,
  Truck,
} from 'lucide-react'
import { dashboardPath, dollars, loadShop, totals, type PilotShop, type PilotOrder } from './commerce.ts'
import type { Opportunity } from './research.ts'
import { marketPhoto, networks } from './campaign.ts'
import { marketEntry } from './markets.ts'
import { Art, CatalogImage, Wordmark } from './store-visuals.tsx'
import { hosted } from './hosted.ts'
import './storefront.css'

export function Storefront({
  shop,
  o,
  tagged,
  medium,
}: {
  shop: PilotShop
  o: Opportunity
  tagged: boolean
  medium?: PilotOrder['medium']
}) {
  const [life, change] = useState(false)
  const [qty, count] = useState(1)
  const [checkout, open] = useState(false)
  const [order, confirm] = useState<PilotOrder>()
  const [busy, setBusy] = useState(false)
  const [error, warn] = useState('')
  const locked = useRef(false)
  const key = useRef('')
  const c = shop.catalog
  const p = c
    ? {
        ...shop.plan,
        price: c.price,
        listing: {
          ...shop.plan.listing,
          title: c.title,
          description: hosted
            ? shop.plan.listing.description
            : c.description.slice(0, -shop.plan.listing.includes.length).trim(),
        },
      }
    : shop.plan
  const l = p.listing
  const goods = p.minLot > 0
  const stock = c?.available ?? totals(shop).remaining
  const illustrated = !!marketEntry(o.id)
  const concept = illustrated || !!marketPhoto(o.en)
  const gallery = illustrated || (c ? c.images.length > 1 : o.en === 'Family Handoff Board' || concept)
  function imageOf(mode = false) {
    return c ? (
      <CatalogImage
        placement="store"
        ideaId={o.id}
        o={o}
        detail={mode}
        src={c.images[mode ? 1 : 0]}
        alt={
          l.title +
          (concept ? (mode ? ' · Concept detail' : ' · Concept image') : mode ? ' · alternate view' : '')
        }
      />
    ) : (
      <Art o={o} life={mode} />
    )
  }
  const channel = tagged ? p.channel : 'direct'
  const sales = dashboardPath(shop.id)
  function showCheckout(state: boolean) {
    open(state)
    window.scrollTo(0, 0)
  }
  async function place() {
    if (locked.current || order || !stock) return
    locked.current = true
    setBusy(true)
    warn('')
    try {
      key.current ||= crypto.randomUUID()
      const updated = await loadShop('/' + shop.id + '/orders', { key: key.current, qty, channel, medium })
      const receipt = updated.orders.find((x) => x.key === key.current)
      if (!receipt) throw Error('Order not confirmed.')
      confirm(receipt)
      window.scrollTo(0, 0)
    } catch {
      warn(
        'We could not confirm your test order. Check available stock and recent orders before trying again.',
      )
      locked.current = false
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="sf">
      <div className="sf-banner">
        <span>
          <FlaskConical size={15} />
          {hosted ? 'Demo privada en tu navegador' : c ? 'Vendure · Prueba privada' : 'Tienda de prueba'} ·
          Sin cobros ni envíos
        </span>
        <a href={sales}>
          Ver resultados <ArrowUpRight size={15} />
        </a>
      </div>
      <div lang="en">
        <div className="sf-nav">
          <span>USA &nbsp; / &nbsp; USD</span>
          <Wordmark brand={l.brand} />
          <button
            disabled={busy || !stock || !!order}
            aria-label="View bag"
            onClick={() => showCheckout(true)}
          >
            <ShoppingBag size={20} />
            <b>{order ? 0 : qty}</b>
          </button>
        </div>
        {!checkout ? (
          <div className="sf-body">
            <div className="sf-gallery">
              <div className="sf-hero">{imageOf(life)}</div>
              {gallery && (
                <div className="sf-thumbs">
                  {[false, true].map((mode, i) => (
                    <button
                      aria-pressed={life === mode}
                      aria-label={i ? (concept ? 'See design detail' : 'See it in use') : 'Product view'}
                      key={i}
                      onClick={() => change(mode)}
                    >
                      {imageOf(mode)}
                    </button>
                  ))}
                </div>
              )}
              {concept && (
                <p className="sf-concept">Concept images · Colors and details may change after sampling.</p>
              )}
            </div>
            <div className="sf-info">
              <div className="sf-eyebrow">{l.category}</div>
              <h1>{l.title}</h1>
              <div className="sf-price">{dollars(p.price)}</div>
              <h2>{l.tagline}</h2>
              <p>{l.description}</p>
              <ul>
                {l.benefits.map((text, i) => (
                  <li key={i}>
                    <span>
                      <Check size={14} />
                    </span>
                    {text}
                  </li>
                ))}
              </ul>
              <div className="sf-actions">
                {stock > 0 && (
                  <div className="sf-qty">
                    <button disabled={qty <= 1} aria-label="Decrease quantity" onClick={() => count(qty - 1)}>
                      <Minus size={16} />
                    </button>
                    <b>{qty}</b>
                    <button
                      aria-label="Increase quantity"
                      disabled={qty >= stock}
                      onClick={() => count(qty + 1)}
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                )}
                <button className="sf-buy" disabled={!stock} onClick={() => showCheckout(true)}>
                  {stock ? (
                    <>
                      Buy now · {dollars(qty * p.price)}
                      <ArrowRight size={20} />
                    </>
                  ) : (
                    'Sold out'
                  )}
                </button>
              </div>
              <div className="sf-label">
                <LockKeyhole size={15} />
                Test checkout · No payment required
              </div>
              <details>
                <summary>What’s included</summary>
                <p>{l.includes}</p>
              </details>
            </div>
          </div>
        ) : (
          <div className="sf-checkout">
            {order ? (
              <>
                <CircleCheck className="sf-success" size={49} />
                <div className="sf-eyebrow">Test order #{order.number}</div>
                <h1>Order confirmed</h1>
                <p>This order is a simulation. Nothing will be charged or delivered.</p>
              </>
            ) : (
              <>
                <button disabled={busy} onClick={() => showCheckout(false)}>
                  <ArrowLeft size={16} />
                  Back to product
                </button>
                <h1>Test checkout</h1>
                <p>No personal details or payment required.</p>
              </>
            )}
            <div className="sf-summary">
              <div>{imageOf()}</div>
              <span>
                <strong>{l.title}</strong>
                <p>
                  Qty {qty} × {dollars(p.price)}
                </p>
              </span>
              <strong>{dollars(qty * p.price)}</strong>
            </div>
            {goods && (
              <p className="sf-address">
                <Truck size={19} />
                Miami, FL 33101 · Sample destination
              </p>
            )}
            <div className="sf-total">
              <strong>Test total</strong>
              <strong>{dollars(qty * p.price)}</strong>
            </div>
            {order ? (
              <div lang="es-AR">
                <p className="sf-ref">
                  Origen del pedido · {channel === 'direct' ? 'Directo' : networks[channel]}
                  {medium === 'paid_social' ? ' · Ads' : medium === 'ugc' ? ' · UGC orgánico' : ''}
                </p>
                <a className="sf-buy" href={sales}>
                  Ver ventas y {goods ? 'stock' : 'capacidad'} <ArrowRight size={18} />
                </a>
              </div>
            ) : (
              <>
                {error && (
                  <p role="alert">
                    {error} <a href={sales}>Check results</a>
                  </p>
                )}
                <button className="sf-buy" disabled={busy} onClick={place}>
                  {busy ? 'Confirming…' : 'Place test order'} <ArrowRight size={18} />
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
