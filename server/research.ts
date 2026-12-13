import { readFile, writeFile, mkdir, readdir, rename, open, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import { reportMarkdown } from '../src/report.ts'
import { usFeeds } from './us-feeds.ts'
import { monidSearch } from './monid.ts'
import {
  codexGenerator,
  fingerprint,
  planQueries,
  signalPriority,
  synthesize,
  type Candidate,
  type Generator,
  type Topic,
} from './synthesis.ts'
import type { ResearchRun, Platform, SourceReport, ResearchState, Channel } from '../src/research.ts'

const folder = '.onda'
const archive = join(folder, 'runs')
const platforms: Platform[] = ['TikTok', 'Reddit', 'YouTube']
const hours = 3600000
const maxHourly = 50,
  maxDaily = 200
type SourceItem = {
  source: string
  sector: string
  title: string
  url: string
  date?: string
  description?: string
  region?: string
}
type Progress = (s: string) => void
type Search = typeof monidSearch
const readJson = async <T>(file: string, empty: T): Promise<T> => {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return empty
    throw new Error('No se pudo leer el archivo local ' + file)
  }
}
async function writeJson(path: string, data: unknown) {
  const temp = path + '.' + process.pid + '.tmp'
  await writeFile(temp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 })
  await rename(temp, path)
}
export async function getKey() {
  const configured = parseEnv(await readFile('.env', 'utf8').catch(() => ''))['MONID_API_KEY']
  return (configured || process.env.MONID_API_KEY || '').trim()
}
export function budget(stamps: number[], now: number) {
  const lastHour = stamps.filter((n) => n > now - hours).length
  const today = stamps.filter((n) => n >= Math.floor(now / (24 * hours)) * 24 * hours).length
  return Math.max(0, Math.min(maxDaily - today, maxHourly - lastHour))
}
async function reserve(now = Date.now()) {
  const path = join(folder, 'usage.json')
  const stamps = (await readJson<number[]>(path, [])).filter((n) => n > now - 24 * hours)
  if (!budget(stamps, now)) return false
  await writeJson(path, stamps.concat(now))
  return true
}
export function collect(
  items: SourceItem[],
  channel: Channel,
  seen: Set<string>,
  now = Date.now(),
): Candidate[] {
  const result: Candidate[] = []
  for (const item of items) {
    const stamp = Date.parse(item.date || '')
    // Monid defaults to a one-month Reddit search, but sometimes returns postedAt:null.
    const monthly = channel === 'Monid' && item.source === 'Reddit' && !item.date
    if (!monthly && (!Number.isFinite(stamp) || stamp > now || stamp < now - 45 * 24 * hours)) continue
    const url = URL.parse(item.url)
    if (
      !url ||
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      !item.title?.trim() ||
      !item.sector
    )
      continue
    url.hash = ''
    for (const k of [...url.searchParams.keys()])
      if (/^utm_|^(fbclid|gclid)$/.test(k)) url.searchParams.delete(k)
    const href = url.href
    if (/(^|\.)reddit\.com$/.test(url.hostname)) {
      const post = url.pathname.match(/\/comments\/([a-z0-9]+)\//i)
      if (post) url.pathname = '/comments/' + post[1] + '/'
    }
    const sig = 'url:' + url.href.replace(/\/$/, '')
    const headline = 'title:' + item.title.toLowerCase().replace(/\W+/g, ' ').trim()
    if (seen.has(sig) || (headline.length > 33 && seen.has(headline))) continue
    seen.add(sig)
    seen.add(headline)
    result.push({
      ...item,
      url: href,
      channel,
      id: fingerprint(sig),
      title: item.title.trim().slice(0, 220),
      ...(monthly ? { date: '', window: 'last-month' as const } : { date: new Date(stamp).toISOString() }),
    })
  }
  return result
}
export async function runSocial(
  queries: Topic[],
  key: string,
  seen: Set<string>,
  progress: Progress,
  claim = reserve,
  search: Search = monidSearch,
) {
  const sources: SourceReport[] = [],
    items: Candidate[] = []
  if (!key || !queries.length) {
    for (const name of platforms)
      sources.push({
        channel: 'Monid',
        name,
        state: key ? 'error' : 'unconfigured',
        count: 0,
        reason: key ? 'No hubo términos válidos para buscar.' : 'Falta MONID_API_KEY.',
      })
    return { items, sources }
  }
  const tasks = queries.slice(0, 10).flatMap(({ term, video, sector }) =>
    platforms.map((platform) => ({
      platform,
      sector,
      term: platform === 'Reddit' ? term : (video ?? term),
    })),
  )
  // Charge the shared free budget before each network operation, even if the response fails.
  let stopped: 'auth' | 'limited' | undefined
  let localLimit = false
  for (let offset = 0; offset < tasks.length && !stopped;) {
    const batch = []
    // Probe the first endpoint alone so a bad token never triggers a sweep.
    const width = offset === 0 ? 1 : 4
    for (let i = 0; i < width && offset < tasks.length; i++) {
      if (!(await claim())) {
        localLimit = true
        stopped = 'limited'
        break
      }
      batch.push(tasks[offset++])
    }
    if (!batch.length) break
    progress('Monid · ' + offset + ' de ' + tasks.length + ' consultas en TikTok, Reddit y YouTube')
    const answers = await Promise.all(batch.map((t) => search(t.platform, t.term, key)))
    for (const [i, a] of answers.entries()) {
      const t = batch[i]
      if (a.state === 'auth' || a.state === 'limited') stopped = a.state
      const fresh = collect(
        a.items.map((item) => ({ ...item, sector: t.sector, source: t.platform })),
        'Monid',
        seen,
      )
      items.push(...fresh.map((item) => ({ ...item, query: t.term })))
      sources.push({
        channel: 'Monid',
        name: t.platform,
        query: t.term,
        count: fresh.length,
        state: a.state,
        reason:
          a.reason ??
          (a.items.length && !fresh.length ? 'Sin entradas nuevas con fecha comprobable.' : undefined),
      })
    }
  }
  if (localLimit)
    sources.push({
      channel: 'Monid',
      name: 'Presupuesto local',
      state: 'limited',
      count: 0,
      reason: 'Se alcanzó el tope gratuito local.',
    })
  return { sources, items }
}

export function selectPool(items: Candidate[]) {
  const bySource = new Map<string, number>()
  return items
    .map((item) => ({ item, priority: signalPriority(item) }))
    .sort((a, b) => b.priority - a.priority || b.item.date.localeCompare(a.item.date))
    .map(({ item }) => item)
    .filter((i) => {
      // Distinct products in the same sector must each reach the analysis.
      const k = i.source + '|' + i.sector + '|' + (i.query ?? ''),
        n = bySource.get(k) || 0
      bySource.set(k, n + 1)
      return n < (i.channel === 'Monid' ? 4 : 6)
    })
}

export async function investigate(
  progress: Progress,
  previous: string[] = [],
  generate: Generator = codexGenerator,
): Promise<ResearchRun> {
  progress('Leyendo medios de EE. UU. y verificando fechas y enlaces')
  const [feeds, web, key] = await Promise.all([
    usFeeds(),
    readJson<SourceItem[]>('data/referencias-usa.json', []),
    getKey(),
  ])
  const seen = new Set<string>()
  const sources: SourceReport[] = []
  const pool = feeds.flatMap((feed) => {
    const results = collect(
      feed.items.map((i) => ({ ...i, source: feed.name, sector: feed.sector })),
      'RSS',
      seen,
    )
    sources.push({ name: feed.name, state: feed.state, channel: 'RSS', count: results.length })
    return results
  })
  const extra = collect(web, 'Web', seen)
  let queries: Topic[] = []
  if (key) {
    progress('Buscando productos de consumo para contrastar en redes')
    queries = await planQueries(selectPool([...extra, ...pool]), generate)
  }
  const social = await runSocial(queries, key, seen, progress)
  sources.push(...social.sources)
  for (const s of new Set(extra.map((i) => i.source))) {
    sources.push({ channel: 'Web', name: s, state: 'ok', count: extra.filter((i) => i.source === s).length })
  }
  const all = [...social.items, ...extra, ...pool]
  const candidates = selectPool(all)
  const input = { candidates, previous, sources, signals: all.length, createdAt: new Date().toISOString() }
  await writeJson(join(folder, 'input.json'), input)
  return finish(input, progress, generate)
}

type Collection = {
  candidates: Candidate[]
  previous: string[]
  sources: SourceReport[]
  signals: number
  createdAt: string
}
async function finish(input: Collection, progress: Progress, generate: Generator): Promise<ResearchRun> {
  const { candidates, sources, signals, previous } = input
  progress('Comparando productos y señales de compra entre ' + candidates.length + ' publicaciones')
  const ideas = await synthesize(candidates, generate, previous)
  return {
    id: String(Date.now()),
    createdAt: new Date().toISOString(),
    ideas,
    sources,
    signals,
    candidates: candidates.length,
  }
}
async function resume(progress: Progress) {
  const input = await readJson<Collection | undefined>(join(folder, 'input.json'), undefined)
  if (!input || !(Math.abs(Date.now() - Date.parse(input.createdAt)) < 2 * hours))
    throw Error('No hay una recolección pendiente de las últimas dos horas. Usá npm run research.')
  progress('Reutilizando señales de la última búsqueda, sin consultar Monid')
  return finish(input, progress, codexGenerator)
}

export async function history() {
  const files = await readdir(archive).catch(() => [] as string[])
  return files
    .filter((f) => /^\d{13}\.json$/.test(f))
    .sort()
    .reverse()
    .map((f) => f.slice(0, 13))
}
export async function report(id: string) {
  return /^\d{13}$/.test(id)
    ? readJson<ResearchRun | undefined>(join(archive, id + '.json'), undefined)
    : undefined
}
export async function savedRun(progress: Progress, retry = false) {
  await mkdir(archive, { recursive: true, mode: 0o700 })
  const lockFile = join(folder, 'scan.lock')
  const pid = Number(await readFile(lockFile, 'utf8').catch(() => ''))
  if (Number.isSafeInteger(pid) && pid > 0) {
    try {
      process.kill(pid, 0)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ESRCH') await unlink(lockFile).catch(() => {})
    }
  }
  const lock = await open(lockFile, 'wx', 0o600).catch(() => {
    throw Error('Ya hay una investigación en curso. Si se interrumpió, revisá .onda/scan.lock.')
  })
  try {
    await lock.writeFile(String(process.pid))
    const prev = await Promise.all((await history()).slice(0, 3).map(report))
    const prior = prev.flatMap((r) => r?.ideas.map((i) => i.title) || [])
    if (!prev.length) {
      const shared = await readJson<ResearchRun | undefined>('data/ultimo-informe.json', undefined)
      if (shared) prior.push(...shared.ideas.map((i) => i.title))
    }
    const run = retry ? await resume(progress) : await investigate(progress, prior)
    await writeFile(join(archive, run.id + '.md'), reportMarkdown(run), { mode: 0o600 })
    await writeJson(join(archive, run.id + '.json'), run)
    await unlink(join(folder, 'input.json')).catch(() => {})
    return run
  } finally {
    await lock.close()
    await unlink(lockFile).catch(() => {})
  }
}

let running = false,
  stage = '',
  error: string | undefined
export function startRun() {
  if (running) return
  running = true
  error = undefined
  void savedRun((s) => {
    stage = s
  })
    .catch((e) => {
      error = e instanceof Error ? e.message.slice(0, 240) : 'No se pudo completar la investigación.'
    })
    .finally(() => {
      running = false
      stage = ''
    })
}
export async function getState(id?: string): Promise<ResearchState> {
  const ids = await history()
  const current =
    (id ? await report(id) : ids.length ? await report(ids[0]) : undefined) ??
    (await readJson<ResearchRun | undefined>('data/ultimo-informe.json', undefined))
  const shared = await readJson<ResearchRun | undefined>('data/ultimo-informe.json', undefined)
  if (shared && !ids.includes(shared.id)) ids.push(shared.id)
  return {
    current,
    history: ids.slice(0, 30).map((id) => ({ id, createdAt: new Date(Number(id)).toISOString() })),
    running,
    stage,
    error,
    configured: !!(await getKey()),
    remaining: budget(await readJson<number[]>(join(folder, 'usage.json'), []), Date.now()),
    shopify: !!(process.env.SHOPIFY_STORE && process.env.SHOPIFY_ADMIN_TOKEN),
    sideShift: !!process.env.SIDESHIFT_API_KEY,
  }
}
