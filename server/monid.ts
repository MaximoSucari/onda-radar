// Fixed routes only. A missing key, failed search or exhausted quota never starts a second run.
const searches = {
  Reddit: '/free/reddit/search',
  TikTok: '/free/tiktok/search',
  YouTube: '/free/youtube/search',
} as const

type Platform = keyof typeof searches
type Item = {
  title: string
  url: string
  date?: string
  description?: string
  region?: string
  likes?: number
  comments?: number
  views?: number
}
type Result = { state: 'ok' | 'error' | 'limited' | 'auth'; items: Item[]; reason?: string }
type RecordData = Record<string, unknown>

function object(value: unknown): RecordData {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as RecordData) : {}
}

function text(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .slice(0, 2500)
    .replace(/<[^>]*>|https?:\/\/\S+|\S+@\S+|(?:^|\s)(?:@|\/?u\/)[\w.-]+/gi, ' ')
    .replace(/\+?\d(?:[(). -]*\d){9,14}\b/g, ' ')
    .replace(/[\s<>]+/g, ' ')
    .trim()
}

// Rebuild links from identifiers, discarding tracking fields, fragments and arbitrary redirects.
function postUrl(platform: Platform, row: RecordData) {
  const raw = row.permalink ?? row.url ?? row.link ?? row.videoUrl
  if (typeof raw !== 'string') return
  const url = URL.parse(raw, platform === 'Reddit' ? 'https://www.reddit.com/' : undefined)
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port) return
  const host = url.hostname.replace(/^(www|m)\./, '')
  if (platform === 'Reddit') {
    const id =
      host === 'redd.it'
        ? url.pathname.slice(1)
        : /^(?:old\.)?reddit\.com$/.test(host)
          ? url.pathname.match(/^\/(?:r\/[\w]+\/)?comments\/([\da-z]+)(?:\/|$)/i)?.[1]
          : undefined
    if (id && /^[\da-z]+$/i.test(id)) return 'https://www.reddit.com/comments/' + id + '/'
  }
  if (platform === 'TikTok' && host === 'tiktok.com') {
    const path = url.pathname.match(/^\/@[\w.-]+\/(?:video|photo)\/\d+\/?$/)?.[0]
    if (path) return 'https://www.tiktok.com' + path.replace(/\/$/, '')
  }
  if (platform === 'YouTube') {
    const id =
      host === 'youtu.be'
        ? url.pathname.slice(1)
        : host !== 'youtube.com'
          ? null
          : url.pathname === '/watch'
            ? url.searchParams.get('v')
            : url.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)\/?$/)?.[1]
    if (id && /^[\w-]{11}$/.test(id)) return 'https://www.youtube.com/watch?v=' + id
  }
}

function count(value: unknown) {
  const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : undefined
}

function normalize(platform: Platform, value: unknown): Item | undefined {
  const row = object(value)
  const url = postUrl(platform, row)
  const description = text(row.description ?? row.caption ?? row.text ?? row.body ?? row.selftext)
  const title = (text(row.title) || description).slice(0, 200)
  if (!title || !url) return
  const item: Item = { title, url }
  if (description && description !== title) item.description = description.slice(0, 500)
  const date = row.postedAt ?? row.publishedAt ?? row.createdAt ?? row.date ?? row.created_utc
  const timestamp =
    typeof date === 'number'
      ? date * (date < 1e11 ? 1000 : 1)
      : typeof date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(date)
        ? Date.parse(date)
        : NaN
  if (Number.isFinite(new Date(timestamp).valueOf())) item.date = new Date(timestamp).toISOString()
  const region = row.region ?? row.countryCode ?? row.country
  if (typeof region === 'string' && /^[a-z]{2}$/i.test(region)) item.region = region.toUpperCase()
  const stats = object(row.stats)
  const likes = count(row.likes ?? row.upvotes ?? row.likeCount ?? stats.likes)
  const comments = count(row.comments ?? row.commentCount ?? row.num_comments ?? stats.comments)
  const views = count(row.views ?? row.viewCount ?? stats.views)
  if (likes !== undefined) item.likes = likes
  if (comments !== undefined) item.comments = comments
  if (views !== undefined) item.views = views
  return item
}

function failure(state: Exclude<Result['state'], 'ok'>, reason: string): Result {
  return { state, items: [], reason }
}

export async function monidSearch(platform: Platform, query: string, key: string): Promise<Result> {
  const token = key.trim()
  if (!token) return failure('auth', 'Falta la clave de Monid.')
  if (!Object.hasOwn(searches, platform) || !query.trim()) return failure('error', 'Búsqueda no válida.')
  const input = {
    query: query.trim(),
    limit: 10,
    ...(platform === 'TikTok' ? { postedWithin: 'this-week', sortBy: 'most-liked' } : {}),
  }
  const signal = AbortSignal.timeout(60000)
  try {
    const response = await fetch('https://api.monid.ai/v1/run', {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'sft', endpoint: searches[platform], input }),
    })
    const run = object(await response.json().catch(() => null))
    const provider = object(run.providerResponse)
    const output = object(run.output)
    const codes = [
      response.status,
      provider.httpStatus,
      run.code,
      object(run.error).code,
      object(provider.error).code,
      object(output.error).code,
    ]
    if (codes.some((c) => c === 401 || c === 403 || c === 'UNAUTHORIZED'))
      return failure('auth', 'Monid no autorizó el acceso.')
    if (codes.some((c) => c === 429 || c === 402 || c === 'RATE_LIMITED'))
      return failure('limited', 'Monid no tiene cuota gratuita disponible.')
    if (
      response.status === 404 &&
      platform === 'Reddit' &&
      run.status === 'COMPLETED' &&
      run.resultCount === 0 &&
      JSON.stringify(provider.error ?? output.error ?? {}).includes('not_found')
    )
      return { state: 'ok', items: [] }
    if (response.status === 202) return failure('error', 'La búsqueda quedó pendiente en Monid.')
    if (
      !response.ok ||
      Number(provider.httpStatus) >= 400 ||
      run.status === 'FAILED' ||
      run.error ||
      provider.error ||
      output.error
    )
      return failure('error', 'Monid no pudo completar la búsqueda.')
    const rows = [
      run.output,
      output.items,
      output.posts,
      output.videos,
      output.results,
      output.data,
      object(output.data).items,
    ].find(Array.isArray)
    if (!rows)
      return run.resultCount === 0
        ? { state: 'ok', items: [] }
        : failure('error', 'Respuesta de Monid no reconocida.')
    const found = new Map<string, Item>()
    for (const value of rows) {
      const item = normalize(platform, value)
      if (item && !found.has(item.url) && !JSON.stringify(item).includes(token)) found.set(item.url, item)
      if (found.size === 10) break
    }
    if (rows.length && !found.size) return failure('error', 'No se recibieron publicaciones verificables.')
    return { state: 'ok', items: [...found.values()] }
  } catch {
    return failure(
      'error',
      signal.aborted ? 'Se agotó el tiempo de consulta a Monid.' : 'No se pudo consultar Monid.',
    )
  }
}
