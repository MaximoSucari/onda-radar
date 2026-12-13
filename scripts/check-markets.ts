import { readFile, rename, writeFile } from 'node:fs/promises'
import { checkMarkets } from '../server/market-check.ts'
import type { MarketCase } from '../src/arbitrage.ts'

const input = new URL('../data/markets.json', import.meta.url)
const output = new URL('../data/market-checks.json', import.meta.url)
const { cases }: { cases: MarketCase[] } = JSON.parse(await readFile(input, 'utf8'))
if (!cases?.length) throw Error('No hay campañas para revisar.')
if (new Set(cases.map((c) => c.url)).size !== cases.length) throw Error('Se esperaba una campaña por URL.')

const checks = await checkMarkets(cases)
const tmp = new URL('market-checks.' + process.pid + '.tmp', output)
await writeFile(tmp, JSON.stringify(checks, null, 2) + '\n')
await rename(tmp, output)

for (const [url, info] of Object.entries(checks)) {
  const detail =
    info.status === 'ok' ? info.buyers + ' apoyos a ' + info.currency + ' ' + info.amount : info.reason
  console.log(info.status + ' · ' + detail + ' · ' + url)
}
