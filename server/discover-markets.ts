import { campfire, readMarketHtml, visibleMarketHtml } from './market-check.ts'

export const index = 'https://camp-fire.jp/projects/search?category=product'
type Read = (url: string) => Promise<string>

async function read(url: string) {
  const response = await fetch(url, {
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.timeout(12000),
    headers: { accept: 'text/html', 'user-agent': 'Onda/1.0 (public campaign discovery)' },
  })
  if (response.status !== 200 || !response.headers.get('content-type')?.startsWith('text/html')) {
    await response.body?.cancel()
    throw Error('CAMPFIRE · HTTP ' + response.status)
  }
  return readMarketHtml(response)
}

function project(html: string, url: string) {
  for (const m of html.matchAll(
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const item = JSON.parse(m[1])
      if (
        item['@type'] !== 'Project' ||
        item.url !== url ||
        typeof item.name !== 'string' ||
        !item.name.trim()
      )
        continue
      const dates = (key: string) =>
        item.additionalProperty.find((field: { name: string }) => field.name === key)?.value
      const date = dates('startDate'),
        endDate = dates('endDate')
      if (
        ![date, endDate].every(
          (d) =>
            typeof d === 'string' &&
            /^\d{4}-\d\d-\d\d$/.test(d) &&
            new Date(d).toISOString().slice(0, 10) === d,
        ) ||
        date > endDate
      )
        continue
      return { name: item.name.trim() as string, date: date as string, endDate: endDate as string }
    } catch {
      /* Unrelated or invalid structured data. */
    }
  }
}

function candidate(html: string, path: string, today: string) {
  const url = 'https://camp-fire.jp' + path
  const data = project(html, url)
  if (!data || data.date > today) return
  const best = campfire(visibleMarketHtml(html))
    .filter(
      (t) => Number.isSafeInteger(t.amount) && t.amount > 0 && Number.isSafeInteger(t.buyers) && t.buyers > 0,
    )
    .sort((a, b) => b.buyers - a.buyers)[0]
  if (!best) return
  return {
    ...data,
    url,
    path,
    currency: 'JPY',
    kind: 'preorder',
    ...best,
    quote:
      best.amount.toLocaleString('en-US') + ' 円 … 支援者：' + best.buyers.toLocaleString('en-US') + '人',
  }
}

// Only the fixed product category and canonical numeric project paths are fetched.
// Each result is a dated observation of pledges, pending human review.
export async function discoverMarkets(load: Read = read, checkedAt = new Date().toISOString()) {
  const page = visibleMarketHtml(await load(index))
  const paths = [
    ...new Set(
      [
        ...page.matchAll(
          /<a\b[^<>]*\shref=["'](?:https:\/\/camp-fire\.jp)?(\/projects\/\d+\/view)(?:\?[^"']*)?["']/gi,
        ),
      ].map((m) => m[1]),
    ),
  ].slice(0, 8)
  if (!paths.length) throw Error('No se encontraron proyectos en la categoría de CAMPFIRE.')
  const candidates = []
  const skipped: string[] = []
  for (const path of paths) {
    try {
      const html = await load('https://camp-fire.jp' + path)
      const item = candidate(html, path, checkedAt.slice(0, 10))
      if (item) {
        candidates.push(item)
        continue
      }
    } catch {
      /* Keep failures separate and never invent missing data. */
    }
    skipped.push(path)
  }
  candidates.sort((a, b) => b.buyers - a.buyers || b.date.localeCompare(a.date))
  return { index, checkedAt, dateField: 'startDate', candidates, skipped }
}
