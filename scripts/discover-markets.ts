import { mkdir, rename, writeFile } from 'node:fs/promises'
import { discoverMarkets } from '../server/discover-markets.ts'

const result = await discoverMarkets()
if (!result.candidates.length)
  throw Error('No se pudo verificar una recompensa. Se conserva el informe anterior.')
const folder = new URL('../.onda/', import.meta.url)
const tmp = new URL('candidates-market.' + process.pid + '.tmp', folder)
await mkdir(folder, { recursive: true, mode: 0o700 })
await writeFile(tmp, JSON.stringify(result, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
await rename(tmp, new URL('candidates-market.json', folder))
for (const c of result.candidates) {
  console.log([c.name, c.date + ' → ' + c.endDate, c.buyers + ' apoyos a JPY ' + c.amount, c.url].join(' · '))
}
console.log(
  result.candidates.length +
    ' candidatos para revisar · ' +
    result.skipped.length +
    ' sin verificar · .onda/candidates-market.json',
)
