import { mkdir, writeFile } from 'node:fs/promises'
import { signals, editorial } from '../server/signals.ts'
import { prices } from '../server/catalog.ts'
import { coverage, drafts, prepare, rank, shopifyCSV } from '../src/engine.ts'
import { printPattern } from '../src/pattern.ts'

const [market = 'us', id = 'vichy'] = process.argv.slice(2)
if (!['us', 'ar'].includes(market)) throw new Error('Mercados disponibles: us, ar')
const [editorialData, trends, catalogue] = await Promise.all([editorial(), signals(), prices()])
const feeds = [...editorialData.feeds, ...trends.feeds]
const snapshot = {
  feeds,
  prices: catalogue,
  checked: new Date().toISOString(),
  shopify: false,
  sideShift: false,
}
const rows = rank(market === 'ar' ? 'ar' : 'us', snapshot)
const row = rows.find((r) => r.idea.id === id)
if (!row) throw new Error('Ideas disponibles: ' + rows.map((r) => r.idea.id).join(', '))
const project = prepare(row, market === 'ar' ? 'ar' : 'us')
const dir = 'planes/' + project.key
await mkdir(dir, { recursive: true })
const packet = {
  draftOnly: true,
  warning:
    'Borrador interno. Modelo de costos y ventas simulados. Validar condiciones por variante e impuestos antes de decidir.',
  checked: snapshot.checked,
  ...project,
  ...drafts(project),
}
const audit = {
  checked: snapshot.checked,
  feeds: feeds.map(({ name, state, items }) => ({ name, state, count: items.length })),
  coverage: { us: coverage('us', snapshot), ar: coverage('ar', snapshot) },
  top10: rows
    .slice(0, 10)
    .map((r) => ({
      id: r.idea.id,
      title: r.idea.title,
      score: r.score,
      parts: r.parts,
      supplier: r.supply.name,
      match: r.supply.match,
      price: r.supply.live ?? null,
      sources: r.evidence.map((e) => e.url),
    })),
}
const pattern = printPattern(project.idea.id)
const json = (value: unknown) =>
  JSON.stringify(value, (key, v) => (key === 'pattern' ? undefined : v), 2) + '\n'
await Promise.all([
  writeFile(dir + '/plan.json', json(packet)),
  writeFile(dir + '/radar.json', json(audit)),
  writeFile(dir + '/shopify.csv', shopifyCSV(project)),
  pattern && writeFile(dir + '/estampa.svg', pattern),
])
console.log(
  dir,
  project.idea.title,
  project.supply.live?.available ? 'Catálogo actualizado' : 'Revisar cotización',
  audit.coverage,
)
