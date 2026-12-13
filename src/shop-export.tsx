import { api as ondaRequest } from './api.ts'
import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Download, ShieldCheck, ShoppingBag } from 'lucide-react'
import { External, Modal, download } from './ui.tsx'
import { shopDraftCSV, type StoreProduct } from './shop-export-csv.ts'
import { hosted } from './hosted.ts'
import { Loading } from './loading.tsx'
import './shop-export.css'

type Shop = { configured: boolean; store: string; trial?: true; zeroStock?: boolean }
type Stock = { ideaId: string; units: number }
type Inventory = Stock & {
  trial?: true
  location: { id: string; name: string }
  images: { name: string; hash: string; size: number }[]
}
type Review = {
  token: string
  expires: number
  store: string
  currency: 'USD'
  status: 'DRAFT'
  product: StoreProduct
  inventory?: Inventory
}
type Receipt = {
  id: string
  url: string
  store: string
  status: 'DRAFT'
  reused: boolean
  inventory?: Inventory
}
type Options = {
  reviewOnOpen?: boolean
  saved?: string
  product: StoreProduct
  close: () => void
  inventory?: Stock
}
const endpoint = '/api/shopify-draft'
const validStore = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(value)
const money = (amount: number) =>
  'USD ' + amount.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
function request(action: 'status' | 'review' | 'create', payload: object = {}, signal?: AbortSignal) {
  const options: RequestInit = { signal, cache: 'no-store', redirect: 'error' }
  if (action === 'status' && !hosted) return ondaRequest(endpoint, options)
  const post: RequestInit = {
    ...options,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-onda-store': '1' },
    body: JSON.stringify(hosted ? { action, ...payload } : payload),
  }
  return hosted
    ? fetch('/api/merchant', { ...post, credentials: 'same-origin' })
    : ondaRequest(endpoint + '/' + action, post)
}

function validInventory(data: Inventory | undefined, stock?: Stock) {
  if (!stock) return data === undefined
  return (
    !!data &&
    data.ideaId === stock.ideaId &&
    /^[a-f0-9]{12}$/.test(data.ideaId) &&
    data.units === stock.units &&
    typeof data.location?.name === 'string' &&
    !!data.location.name.trim() &&
    /^gid:\/\/shopify\/Location\/[1-9]\d*$/.test(data.location.id) &&
    Array.isArray(data.images) &&
    data.images.length > 0 &&
    data.images.length <= 10 &&
    data.images.every(
      (image) => /^[a-f0-9]{64}$/.test(image.hash) && typeof image.name === 'string' && image.size > 0,
    )
  )
}

function downloadCSV(product: StoreProduct) {
  const csv = shopDraftCSV(product)
  download('onda-' + product.sku.replace(/[^A-Za-z0-9_-]/g, '-') + '.csv', csv, 'text/csv;charset=utf-8')
}
export function ShopExport(props: Options) {
  return hosted && !props.reviewOnOpen ? <PreviewCSV {...props} /> : <AccountExport {...props} />
}
function PreviewCSV({ product, close }: Options) {
  const [error, warn] = useState('')
  const [ready, setReady] = useState(false)
  return (
    <Modal title="CSV para Shopify" close={close}>
      <div className="shop-export">
        <div className="sx-card">
          <div>
            <ShoppingBag size={19} />
            <strong>{product.title}</strong>
            <span>Borrador</span>
          </div>
          <p>{product.description}</p>
          <div>
            <b>{money(product.price)}</b>
            <small>SKU · {product.sku}</small>
          </div>
        </div>
        <p>
          El archivo incluye la ficha y el precio en USD para importar como borrador. Las imágenes y el stock
          de prueba quedan en este navegador. No se envía nada a Shopify.
        </p>
        <button
          className="primary"
          onClick={() => {
            try {
              downloadCSV(product)
              setReady(true)
              warn('')
            } catch (e) {
              warn(e instanceof Error ? e.message : 'No se pudo generar el archivo.')
            }
          }}
        >
          <Download size={16} />
          Descargar CSV
        </button>
        {error ? (
          <p role="alert" className="sx-error">
            {error}
          </p>
        ) : (
          ready && (
            <p role="status" className="sx-ready">
              CSV preparado · Producto sin publicar.
            </p>
          )
        )}
      </div>
    </Modal>
  )
}
function AccountExport({ product, close, inventory, saved, reviewOnOpen }: Options) {
  const [shop, setShop] = useState<Shop>()
  const [review, setReview] = useState<Review>()
  const [approval, approve] = useState(false)
  const [receipt, setReceipt] = useState<Receipt>()
  const [pending, setPending] = useState<'review' | 'create'>()
  const [uncertain, setUncertain] = useState(false)
  const [error, setError] = useState('')
  const [csvReady, setCsvReady] = useState(false)
  const [loaded, showImage] = useState<number[]>([])
  const imagesReady = !review?.inventory || review.inventory.images.length === loaded.length
  const sending = useRef(false)
  const card = review?.product ?? product
  useEffect(() => {
    const controller = new AbortController()
    request('status', {}, controller.signal)
      .then(async (r) => {
        if (!r.ok) throw Error()
        const status: Shop = await r.json()
        if (status.configured && !validStore(status.store)) throw Error()
        if (!controller.signal.aborted) setShop(status)
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setShop({ configured: false, store: '' })
          setError('No se pudo verificar la conexión. Podés descargar la ficha para importarla manualmente.')
        }
      })
    return () => controller.abort()
  }, [])
  const started = useRef(false)
  useEffect(() => {
    if (reviewOnOpen && !started.current && shop?.configured && inventory && !saved) {
      started.current = true
      void preview(inventory)
    }
  }, [shop])
  function exportCSV() {
    try {
      downloadCSV(product)
      setCsvReady(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo generar el archivo.')
    }
  }
  async function preview(stock?: Stock) {
    if (pending || !shop?.configured || uncertain || receipt) return
    setPending('review')
    setError('')
    approve(false)
    showImage([])
    const { title, description, price, sku } = product
    try {
      const response = await request('review', { title, description, price, sku, inventory: stock })
      const result = await response.json()
      if (!response.ok) {
        if (result.uncertain) setUncertain(true)
        throw Error(result.error || 'Revisá el acceso a la tienda.')
      }
      const data: Review = result
      if (
        !data.product ||
        !validInventory(data.inventory, stock) ||
        (stock && data.inventory?.trial !== shop.trial) ||
        data.currency !== 'USD' ||
        data.store !== shop.store ||
        data.status !== 'DRAFT' ||
        !data.token ||
        data.product.sku !== sku.trim() ||
        data.product.price !== price ||
        data.product.title !== title.trim() ||
        data.product.description !== description.replace(/\r\n?/g, '\n').trim()
      )
        throw Error('La ficha o la tienda cambiaron. Volvé a revisar la exportación.')
      setReview(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo verificar la tienda.')
    } finally {
      setPending(undefined)
    }
  }
  async function create() {
    if (!approval || !review || !imagesReady || sending.current || uncertain || receipt || pending) return
    sending.current = true
    setPending('create')
    setError('')
    try {
      const response = await request('create', {
        token: review.token,
        confirm: true,
        product: review.product,
        ...(review.inventory ? { inventory: review.inventory, confirmMedia: true } : {}),
      })
      const result = await response.json()
      if (!response.ok) {
        if (result.uncertain || response.status >= 500) setUncertain(true)
        setError(result.error || 'No se pudo guardar el borrador.')
        return
      }
      const data: Receipt = result
      const id = /^gid:\/\/shopify\/Product\/(\d+)$/.exec(data.id)?.[1]
      if (
        !id ||
        data.status !== 'DRAFT' ||
        data.store !== review.store ||
        JSON.stringify(data.inventory) !== JSON.stringify(review.inventory) ||
        data.url !== 'https://' + review.store + '/admin/products/' + id
      )
        throw Error()
      setReceipt(data)
      if (data.inventory) window.dispatchEvent(new Event('onda:shopify-saved'))
    } catch {
      setUncertain(true)
    } finally {
      sending.current = false
      approve(false)
      setReview(undefined)
      setPending(undefined)
    }
  }
  return (
    <Modal title={saved ? 'Ficha de Shopify' : 'Exportar a Shopify'} close={close}>
      <div className="shop-export">
        <div className="sx-card">
          <div>
            <ShoppingBag size={19} />
            <strong>{card.title}</strong>
            <span>{saved ? 'Versión local' : 'Borrador'}</span>
          </div>
          <p>{card.description}</p>
          <div>
            <b>{money(card.price)}</b>
            <small>SKU · {card.sku}</small>
          </div>
        </div>
        {error && (
          <p className="sx-error" role="alert">
            {error}
          </p>
        )}
        {receipt ? (
          <div className="sx-success" role="status">
            <h3>
              <CheckCircle2 size={18} />
              {receipt.reused ? 'El borrador ya existía' : 'Borrador guardado'}
            </h3>
            <p>{receipt.store} · Producto sin publicar.</p>
            {receipt.inventory && (
              <p>
                {receipt.inventory.images.length} imágenes verificadas · {receipt.inventory.units} unidades en{' '}
                {receipt.inventory.location.name}.
              </p>
            )}
            <External href={receipt.url}>Ver borrador en Shopify</External>
          </div>
        ) : uncertain ? (
          <p role="alert" className="sx-stop">
            No se pudo confirmar el estado. Revisá el SKU {card.sku} en Productos de {shop?.store} antes de
            continuar. Onda no repetirá la operación.
          </p>
        ) : !shop ||
          pending === 'review' ||
          (reviewOnOpen && !started.current && shop.configured && inventory && !saved) ? (
          <Loading
            variant="card"
            label={shop ? 'Verificando el borrador y las imágenes' : 'Consultando Shopify'}
          />
        ) : review ? (
          <div className="sx-review">
            <h3>
              <ShieldCheck size={18} />
              Confirmar una ficha en {review.store}
            </h3>
            {review.inventory ? (
              <div className="sx-test-store">
                <p>
                  <b>
                    {hosted || review.inventory.trial ? 'Tienda vinculada · Shopify' : 'Tienda de desarrollo'}{' '}
                    · {review.inventory.location.name}
                  </b>
                </p>
                <p>Stock inicial · {review.inventory.units} unidades</p>
                <div className="sx-images">
                  {review.inventory.images.map((image, i) => {
                    const src = hosted
                      ? '/demo-assets/' + review.inventory!.ideaId + '/' + i + '.png?v=' + image.hash
                      : endpoint + '/image/' + review.inventory!.ideaId + '/' + i + '/' + image.hash
                    return (
                      <a href={src} key={i} target="_blank" rel="noreferrer">
                        <img
                          className={!loaded.includes(i) ? 'ol-image' : undefined}
                          src={src}
                          alt={image.name}
                          onLoad={() => showImage((old) => (old.includes(i) ? old : [...old, i]))}
                          onError={() =>
                            setError('No pudimos mostrar una imagen. Volvé atrás y revisá la ficha otra vez.')
                          }
                        />
                        <small>{image.name}</small>
                      </a>
                    )
                  })}
                </div>
                <p>
                  La ficha quedará en borrador, sin publicar. Shopify almacena las imágenes en su red de
                  archivos. <b>Quien tenga el enlace de una imagen podría verla.</b>
                </p>
              </div>
            ) : (
              <p>
                Se guardarán el título, la descripción, el precio y el SKU que ves arriba. El producto quedará
                en borrador, sin publicar ni cargar inventario.
              </p>
            )}
            <label>
              <input
                type="checkbox"
                checked={approval}
                disabled={!!pending || !imagesReady}
                onChange={(e) => approve(e.target.checked)}
              />
              {review.inventory
                ? 'Autorizo guardar este borrador con el stock indicado y subir las imágenes a Shopify con acceso por enlace.'
                : 'Revisé esta ficha y autorizo guardar un borrador en esta tienda.'}
            </label>
            <div className="sx-actions">
              <button
                className="button"
                disabled={!!pending}
                onClick={() => {
                  setReview(undefined)
                  approve(false)
                }}
              >
                Volver
              </button>
              <button
                className="primary"
                disabled={!!pending || !approval || !imagesReady}
                onClick={() => void create()}
              >
                {pending ? 'Guardando y verificando…' : 'Confirmar y guardar borrador'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {saved &&
            (!shop?.configured ||
              saved.startsWith('https://admin.shopify.com/store/' + shop.store.split('.')[0] + '/')) ? (
              <div className="sx-success">
                <h3>
                  <CheckCircle2 size={18} />
                  Producto registrado para este SKU
                </h3>
                <p>
                  La ficha de arriba es la versión local. Podés abrir el producto guardado en Shopify. Los
                  cambios locales no lo sobrescriben.
                </p>
                <External href={saved}>Ver producto en Shopify</External>
              </div>
            ) : shop?.configured ? (
              <div className="sx-review">
                <h3>
                  <ShieldCheck size={18} />
                  {shop.store}
                </h3>
                {inventory ? (
                  <p>
                    Prepará un producto nuevo con imágenes, precio y {inventory.units} unidades.{' '}
                    {hosted || shop.trial
                      ? 'Onda verificará la tienda autorizada, el plan y la moneda USD antes de subir archivos.'
                      : 'Onda verificará que sea una tienda de desarrollo en USD antes de subir archivos.'}
                  </p>
                ) : (
                  <p>
                    Revisá que la tienda use USD y confirmá antes de guardar. El producto quedará sin publicar
                    y sin inventario.
                  </p>
                )}
                <button className="primary" disabled={!!pending} onClick={() => void preview(inventory)}>
                  Revisar borrador
                </button>
                {inventory && !shop.zeroStock && (
                  <button className="sx-basic" disabled={!!pending} onClick={() => void preview()}>
                    Revisar solo ficha y precio, sin imágenes ni stock
                  </button>
                )}
              </div>
            ) : (
              <p className="sx-state" role="status">
                Sin tienda conectada. Podés descargar la ficha con precio. Para subir fotos y stock, conectá
                una tienda autorizada en USD.
              </p>
            )}
            <div className="sx-csv">
              <h3>Importación manual</h3>
              <p>
                En Shopify, abrí <b>Productos → Importar</b> y agregá el CSV. Dejá desmarcadas las opciones de
                publicar y sobrescribir. Verificá que figure como borrador antes de importar.
              </p>
              <div className="sx-actions">
                <button
                  className={shop?.configured ? 'button' : 'primary'}
                  disabled={!!pending}
                  onClick={exportCSV}
                >
                  <Download size={16} />
                  Descargar CSV
                </button>
                <External href="https://help.shopify.com/es/manual/products/import-export/import-products">
                  Guía de Shopify
                </External>
              </div>
              {csvReady && (
                <p role="status" className="sx-ready">
                  CSV preparado · 1 borrador sin imágenes ni inventario.
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
