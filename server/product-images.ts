import { marketEntry, photoFiles } from '../src/markets.ts'
import sharp from 'sharp'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { marketPhoto, photoIndex } from '../src/campaign.ts'
import { sectors } from '../src/sector-index.ts'
import { lookup } from './supply.ts'

export type ProductImage = { name: string; bytes: Buffer; mime: 'image/png' }
const assets = () => join(process.cwd(), 'public')

// Hosted demo galleries have two views. Keep zooms out of Shopify's upload
// list, where only the original views are uploaded.
export async function hostedImages(ideaId: string): Promise<ProductImage[]> {
  const files = await productImages(ideaId)
  if (files.length === 1 && marketEntry(ideaId)) {
    const bytes = await sharp(files[0].bytes)
      .extract({ left: 200, top: 200, width: 800, height: 800 })
      .png()
      .toBuffer()
    files.push({ name: ideaId + '-concept-detail.png', mime: 'image/png', bytes })
  }
  return files
}
// The demo's original campaign and category assets are PNG sprite sheets. Decode
// one tile at source resolution so another listing never goes to the product.
async function tile(name: string, columns: number, rows: number, index: number) {
  const file = sharp(join(assets(), name))
  const { width, height } = await file.metadata()
  const x = index % columns,
    y = Math.floor(index / columns)
  const left = Math.round((width * x) / columns) + 2,
    top = Math.round((height * y) / rows) + 2
  return file
    .extract({
      left,
      top,
      width: Math.round((width * (x + 1)) / columns) - left - 2,
      height: Math.round((height * (y + 1)) / rows) - top - 2,
    })
    .png()
    .toBuffer()
}

export async function productImages(ideaId: string): Promise<ProductImage[]> {
  if (!/^[0-9a-f]{12}$/.test(ideaId)) throw new Error('Identificador de idea inválido.')
  const o = await lookup(ideaId)
  if (!o) throw new Error('Idea sin ficha.')
  const entry = marketEntry(ideaId)
  if (entry && /^[a-z-]+$/.test(entry.slug)) {
    return Promise.all(
      photoFiles(entry).map(async (file, index) => ({
        name: ideaId + (index ? '-concept-detail.png' : '-concept.png'),
        mime: 'image/png' as const,
        bytes: await sharp(join(assets(), 'photos', file))
          .resize(1200, 1200)
          .png()
          .toBuffer(),
      })),
    )
  }
  const main = marketPhoto(o.en)
  const detail = marketPhoto(o.en, true)
  if (main && detail) {
    const sheet = sharp(join(assets(), 'market.png'))
    return Promise.all(
      [main, detail].map(async (frame, i) => ({
        name: ideaId + (i ? '-concept-detail.png' : '-concept.png'),
        mime: 'image/png' as const,
        bytes: await sheet.clone().extract(frame).png().toBuffer(),
      })),
    )
  }
  if (o.en === 'Family Handoff Board') {
    return Promise.all(
      ['relay.png', 'relay-life.png'].map(async (name) => ({
        name,
        mime: 'image/png' as const,
        bytes: await readFile(join(assets(), name)),
      })),
    )
  }
  const images: ProductImage[] = []
  const n = photoIndex.indexOf(o.en)
  if (n >= 0)
    images.push({
      name: ideaId + '-concept.png',
      bytes: await tile('campanas.png', 5, 2, n),
      mime: 'image/png',
    })
  const sector = sectors.indexOf(o.sector)
  images.push({
    name: ideaId + '-category.png',
    bytes: await tile('rubros.png', 4, 4, sector < 0 ? 14 : sector),
    mime: 'image/png',
  })
  return images
}
