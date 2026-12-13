import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { StoreProduct } from '../src/shop-export-csv.ts'

type Proof = {
  status?: 'ACTIVE' | 'DRAFT'
  store: string
  productId: string
  ideaId: string
  units: number
  images: number
  product: StoreProduct
}
function valid(v: Proof) {
  return (
    /^[a-z0-9][a-z0-9-]{0,61}\.myshopify\.com$/.test(v.store) &&
    /^[1-9]\d+$/.test(v.productId) &&
    /^[0-9a-f]{12}$/.test(v.ideaId) &&
    v.product.sku === 'ONDA-' + v.ideaId.toUpperCase() &&
    Number.isInteger(v.images) &&
    v.images > 0 &&
    Number.isInteger(v.units) &&
    v.units >= 0 &&
    (v.status === undefined || v.status === 'ACTIVE' || v.status === 'DRAFT') &&
    v.product.price > 0 &&
    typeof v.product.title === 'string' &&
    typeof v.product.description === 'string'
  )
}
// Report only the last verified snapshot. This endpoint never writes to Shopify
// or infers a live connection from the presence of a receipt.
export async function saveShopProof(v: Proof, dir = '.onda/shopify-draft') {
  if (!valid(v)) throw Error('Comprobante inválido')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const filename = join(dir, 'proof-' + v.ideaId + '.json')
  const tmp = filename + '.' + randomUUID() + '.tmp'
  await writeFile(tmp, JSON.stringify({ ...v, checkedAt: new Date().toISOString() }), { mode: 0o600 })
  await rename(tmp, filename)
}
export async function readShopProof(ideaId: string, dir = '.onda/shopify-draft') {
  if (!/^[a-f0-9]{12}$/.test(ideaId)) return {}
  try {
    const saved = JSON.parse(await readFile(join(dir, 'proof-' + ideaId + '.json'), 'utf8'))
    if (!valid(saved) || saved.ideaId !== ideaId || !Number.isFinite(Date.parse(saved.checkedAt))) return {}
    return {
      status: saved.status ?? 'DRAFT',
      checkedAt: saved.checkedAt,
      units: saved.units,
      product: saved.product,
      images: saved.images,
      url: 'https://admin.shopify.com/store/' + saved.store.split('.')[0] + '/products/' + saved.productId,
    }
  } catch {
    return {}
  }
}
