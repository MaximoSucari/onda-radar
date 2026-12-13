// Build the hosted catalog exclusively from the ten versioned ideas and public art.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import run from '../data/ultimo-informe.json' with { type: 'json' }
import { productImages } from '../server/product-images.ts'

for (const { id } of run.ideas) {
  if (!/^[a-f0-9]{12}$/.test(id)) throw Error('ID de catálogo inválido.')
  const folder = join('dist-web', 'demo-assets', id)
  const files = await productImages(id)
  if (files.length !== 2) throw Error('Revisá las imágenes de ' + id)
  await mkdir(folder, { recursive: true })
  for (const [i, file] of files.entries()) await writeFile(join(folder, i + '.png'), file.bytes)
}
console.log('Catálogo web generado para ' + run.ideas.length + ' ideas.')
