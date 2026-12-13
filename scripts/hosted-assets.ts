// Include older listings: the browser keeps local orders and shops across deployments.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import run from '../data/ultimo-informe.json' with { type: 'json' }
import archive from '../data/archivo-usa.json' with { type: 'json' }
import { catalog } from '../src/markets.ts'
import { hostedImages } from '../server/product-images.ts'
import sharp from 'sharp'

const ids = new Set([...run.ideas, ...archive.ideas, ...catalog].map((item) => item.id))
for (const id of ids) {
  if (!/^[a-f0-9]{12}$/.test(id)) throw Error('ID de catálogo inválido.')
  const folder = join('dist-web', 'demo-assets', id)
  const files = await hostedImages(id)
  if (files.length !== 2) throw Error('Revisá las imágenes de ' + id)
  await mkdir(folder, { recursive: true })
  for (const [i, file] of files.entries()) {
    const preview = await sharp(file.bytes)
      .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
      .png(id === '2b2c18e1b4da' ? { compressionLevel: 8 } : { palette: true, quality: 95, effort: 2 })
      .toBuffer()
    await writeFile(join(folder, i + '.png'), preview)
  }
}
console.log('Catálogo web generado para ' + ids.size + ' ideas.')
