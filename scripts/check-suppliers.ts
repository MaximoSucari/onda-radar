import { readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { checkSupplierLinks, mergeLinks, supplierUrls, type SupplierLinks } from '../server/supplier-links.ts'
import type { Vendor } from '../src/supply.ts'

const folder = 'data/supply'
const output = 'data/supplier-links.json'
const missingOnly = process.argv.includes('--missing')
const files = (await readdir(folder)).filter((name) => /^[a-f0-9]{12}\.json$/.test(name)).sort()
const offers: Vendor[] = (
  await Promise.all(files.map(async (name) => JSON.parse(await readFile(folder + '/' + name, 'utf8'))))
).flat()
const urls = supplierUrls(offers).sort()
if (!urls.length) throw Error('No se encontraron enlaces de proveedores en el catálogo.')
let previous: SupplierLinks = {}
try {
  previous = JSON.parse(await readFile(output, 'utf8'))
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
}
const pending = urls.filter((url) => !missingOnly || !previous[url])
const fresh = await checkSupplierLinks(pending.map((url) => ({ url, sources: [] })))
const latest = mergeLinks(previous, fresh)
const entries = urls.map((url) => [url, latest[url]] as const)
const tmp = output + '.' + process.pid + '.tmp'
await writeFile(tmp, JSON.stringify(Object.fromEntries(entries), null, 2) + '\n')
await rename(tmp, output)
const count = (status: string) => entries.filter(([, info]) => info.status === status).length
console.log(
  `Se revisaron ${pending.length} enlaces. Total: ${count('ok')} accesibles, ${count('gone')} retirados, ${count('blocked')} restringidos, ${count('unknown')} sin confirmar.`,
)
for (const v of offers)
  if (latest[v.url]?.status === 'gone') console.log(`Ficha retirada: ${v.vendor} · ${v.url}`)
