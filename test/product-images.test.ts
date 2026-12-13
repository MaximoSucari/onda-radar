import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import sharp from 'sharp'
import { hostedImages, productImages } from '../server/product-images.ts'
import { catalog } from '../src/markets.ts'
import { marketPhoto, marketTile } from '../src/campaign.ts'
import type { ResearchRun } from '../src/research.ts'

test('Cada producto conserva la misma imagen conceptual y el mismo detalle en radar y tienda', async () => {
  const { ideas }: ResearchRun = JSON.parse(await readFile('data/ultimo-informe.json', 'utf8'))
  const sheet = sharp('public/market.png')
  const { width, height } = await sheet.metadata()
  assert.equal(width, marketTile * 3)
  assert.equal(height, width)
  const products = ideas.filter(({ en }) => en !== 'Family Handoff Board')
  assert.equal(products.length, 9)
  const cells = new Set<number>()
  for (const { en, id } of products) {
    assert.equal(id, createHash('sha256').update(en).digest('hex').slice(0, 12))
    const main = marketPhoto(en)
    const detail = marketPhoto(en, true)
    assert.ok(main && detail, en)
    const x = Math.floor(main.left / marketTile)
    const y = Math.floor(main.top / marketTile)
    cells.add(y * 3 + x)
    assert.ok(main.left > x * marketTile && main.top > y * marketTile)
    assert.ok(main.left + main.width < (x + 1) * marketTile)
    assert.ok(main.top + main.height < (y + 1) * marketTile)
    assert.ok(detail.left > main.left && detail.top > main.top)
    assert.ok(detail.left + detail.width < main.left + main.width)
    assert.ok(detail.top + detail.height < main.top + main.height)
    const images = await productImages(id)
    assert.equal(images.length, 2)
    for (const [index, image] of images.entries()) {
      assert.ok(image.name.startsWith(id + '-concept'))
      assert.equal(image.mime, 'image/png')
      const expected: Buffer = await sheet
        .clone()
        .extract(index ? detail : main)
        .raw()
        .toBuffer()
      const actual = await sharp(image.bytes).raw().toBuffer()
      assert.ok(actual.equals(expected), en)
    }
  }
  assert.equal(cells.size, 9)
  assert.equal(marketPhoto('Family Handoff Board'), undefined)
  assert.equal(marketPhoto('Unrelated product'), undefined)
})

test('La galería de cada caso internacional muestra el vector y un detalle, sin duplicar la carga a Shopify', async () => {
  for (const entry of catalog) {
    const uploaded = await productImages(entry.id)
    assert.equal(uploaded.length, 1)
    const [product, detail] = await hostedImages(entry.id)
    const expected = await sharp('public/concepts/' + entry.slug + '.svg', { density: 180 })
      .resize(1200, 1200)
      .png()
      .toBuffer()
    assert.ok(product.bytes.equals(expected), entry.slug)
    const crop = await sharp(expected)
      .extract({ left: 200, top: 200, width: 800, height: 800 })
      .png()
      .toBuffer()
    assert.ok(detail.bytes.equals(crop), entry.slug)
  }
})

test('Las tiendas del informe anterior conservan sus dos vistas al actualizar la web', async () => {
  const { ideas }: ResearchRun = JSON.parse(await readFile('data/archivo-usa.json', 'utf8'))
  for (const { id } of ideas) {
    const imgs = await hostedImages(id)
    assert.equal(imgs.length, 2)
    for (const file of imgs) assert.equal((await sharp(file.bytes).metadata()).format, 'png')
  }
})
