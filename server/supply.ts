import { marketEntry, toIdea } from '../src/markets.ts'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { history, report } from './research.ts'
import { discover, validated } from './discovery.ts'
import {
  availableOffers,
  checkSupplierLinks,
  mergeLinks,
  supplierUrls,
  type SupplierLinks,
} from './supplier-links.ts'
import type { Opportunity, ResearchRun } from '../src/research.ts'
import type { Vendor, SupplyState } from '../src/supply.ts'

async function read<T>(path: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return undefined
  }
}
export async function lookup(id: string) {
  const item = marketEntry(id)
  if (item) return toIdea(item)
  const find = (r?: ResearchRun) => r?.ideas?.find((i) => i.id === id)
  const saved = find(await read<ResearchRun>('data/ultimo-informe.json'))
  if (saved) return saved
  const legacy = find(await read<ResearchRun>('data/archivo-usa.json'))
  if (legacy) return legacy
  for (const run of await history()) {
    const idea = find(await report(run))
    if (idea) return idea
  }
}
export function supplyService(
  search = discover,
  folder = '.onda/supply',
  find = lookup,
  check: ((offers: Vendor[]) => Promise<SupplierLinks>) | undefined = search === discover
    ? checkSupplierLinks
    : undefined,
) {
  const jobs = new Map<string, SupplyState>()
  let active = 0
  const queue: (() => void)[] = []
  function next() {
    while (active < 2 && queue.length) queue.shift()!()
  }
  async function save(id: string, state: SupplyState) {
    await mkdir(folder, { recursive: true, mode: 0o700 })
    const path = join(folder, id + '.json')
    const tmp = path + '.' + process.pid + '.tmp'
    await writeFile(tmp, JSON.stringify(state, null, 2), { mode: 0o600 })
    await rename(tmp, path)
  }
  async function run(idea: Opportunity, old: SupplyState, baseline?: Vendor) {
    const { id } = idea
    active++
    const domains = new Set<string>()
    const progress = (domain?: string) => {
      if (domain) domains.add(domain)
      jobs.set(id, { ...old, running: true, error: undefined, domains: [...domains] })
    }
    progress()
    try {
      const checked = check && old.offers.length ? await check(old.offers) : {}
      let links = mergeLinks(old.links ?? {}, checked)
      if (Object.keys(links).length) {
        old = { ...old, offers: availableOffers(old.offers, links), links }
        progress()
      }
      const retired = Object.keys(links).filter((url) => links[url].status === 'gone')
      const candidates = validated(await search(idea, old.offers[0] ?? baseline, progress, retired), idea)
      if (check && candidates.length) {
        const fresh = candidates.filter((v) => supplierUrls([v]).some((url) => !checked[url]))
        if (fresh.length) links = mergeLinks(links, await check(fresh))
      }
      const found = availableOffers(candidates, links)
      if (!found.length || (!found.some((v) => v.tiers.length) && old.offers.some((v) => v.tiers.length)))
        throw new Error('Sin resultados')
      // Prefer a same-day quote with documented turnaround and minimum over a different,
      // less specific variant from the same listing. Keep each offer and its evidence intact.
      const detailed = old.offers.filter(
        (v) =>
          v.tiers.length &&
          found.some(
            (n) =>
              n.url === v.url &&
              n.checked === v.checked &&
              ((v.stage !== 'unknown' && n.stage === 'unknown') ||
                (v.minimum !== null && n.minimum === null && v.tiers[0].price === n.tiers[0]?.price)),
          ),
      )
      const offers = validated(
        [
          ...detailed,
          ...found.filter((v) => v.tiers.length),
          ...availableOffers(old.offers, links),
          ...found.filter((v) => !v.tiers.length),
        ],
        idea,
      ).slice(0, 8)
      const state: SupplyState = {
        running: false,
        updated: Date.now(),
        offers,
        ...(Object.keys(links).length ? { links } : {}),
        ...(domains.size ? { domains: [...domains] } : {}),
      }
      await save(id, state)
      jobs.set(id, state)
    } catch {
      // A failed search must not resurrect retired listings on the next server start.
      if (old.links) await save(id, old).catch(() => {})
      jobs.set(id, {
        ...old,
        running: false,
        error: 'No pudimos verificar tarifas nuevas. Revisá el acceso de Codex a la web y volvé a intentar.',
      })
    } finally {
      active--
      next()
    }
  }
  return async (
    id: string,
    action: 'read' | 'start' | 'refresh' = 'read',
  ): Promise<SupplyState | undefined> => {
    if (!/^[a-f0-9]{12}$/.test(id)) return
    const job = jobs.get(id)
    if (job && (job.running || action === 'read')) return job
    const idea = await find(id)
    if (!idea) return
    const stored = jobs.get(id) ?? (await read<SupplyState>(join(folder, id + '.json')))
    const seeds = validated(await read('data/supply/' + id + '.json'), idea)
    const saved = validated(stored?.offers, idea)
    const all = [...saved, ...seeds]
    const index = (await read<SupplierLinks>('data/supplier-links.json')) ?? {}
    const catalog = Object.fromEntries(
      supplierUrls(all)
        .filter((url) => index[url])
        .map((url) => [url, index[url]]),
    )
    const links = mergeLinks(catalog, stored?.links ?? {})
    const lost = all.some(
      (v) => links[v.url]?.status === 'gone' && Date.parse(links[v.url].checkedAt) > (stored?.updated ?? 0),
    )
    const current: SupplyState = jobs.get(id)?.running
      ? jobs.get(id)!
      : {
          offers: validated(availableOffers(all, links), idea),
          running: false,
          updated: saved.length ? stored?.updated : undefined,
          ...(Object.keys(links).length ? { links } : {}),
          ...(stored?.domains ? { domains: stored.domains } : {}),
        }
    if (
      action === 'read' ||
      current.running ||
      (action === 'start' && !lost && current.updated && Date.now() - current.updated < 86400000)
    )
      return current
    const pending = { ...current, running: true, error: undefined, domains: [] }
    jobs.set(id, pending)
    queue.push(() => {
      void run(idea, current, all[0])
    })
    next()
    return pending
  }
}
export const supply = supplyService()
