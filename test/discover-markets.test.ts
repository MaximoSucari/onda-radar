import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { discoverMarkets, index } from '../server/discover-markets.ts'

const base = 'https://camp-fire.jp/projects/'
const now = '2026-12-13T12:00:00.000Z'
const link = (id: number) => '<a href="/projects/' + id + '/view?list=product">test</a>'
const card = (price: string, count: number) =>
  '<div class="info-area"><p class="price">' +
  price +
  '円</p><p class="patrons">支援者：' +
  count +
  '人</p></div>'
function page(url: string, date: string, offers: string) {
  return (
    '<script type="application/ld+json">' +
    JSON.stringify({
      '@type': 'Project',
      name: 'Name',
      url,
      additionalProperty: [
        { name: 'startDate', value: date },
        { name: 'endDate', value: '2026-12-30' },
      ],
    }) +
    '</script>' +
    offers
  )
}

test('discovers only canonical product pages and pairs the leading reward with its own price', async () => {
  const requests: string[] = []
  const result = await discoverMarkets(async (url) => {
    requests.push(url)
    if (url === index)
      return (
        link(1) +
        link(1) +
        link(2) +
        '<a href="https://evil.test/projects/3/view"></a><script>' +
        link(4) +
        '</script>'
      )
    return page(url, '2026-12-01', card('1,999', 4) + card('3,500', url === base + '1/view' ? 100 : 301))
  }, now)
  assert.deepEqual(requests, [index, base + '1/view', base + '2/view'])
  assert.deepEqual(
    result.candidates.map((c) => [c.path, c.date, c.amount, c.buyers, c.kind]),
    [
      ['/projects/2/view', '2026-12-01', 3500, 301, 'preorder'],
      ['/projects/1/view', '2026-12-01', 3500, 100, 'preorder'],
    ],
  )
})

test('skips missing data, mismatched links, blocked pages and future or empty campaigns', async () => {
  const result = await discoverMarkets(async (url) => {
    if (url === index) return [1, 2, 3, 4, 5].map(link).join('')
    if (url === base + '1/view') throw Error('blocked')
    if (url === base + '2/view') return page(url, '2026-12-14', card('55', 3))
    if (url === base + '3/view') return page(url, '2026-12-01', card('55', 0))
    if (url === base + '4/view') return page('unrelated', '2026-12-01', card('55', 3))
    return card('55', 3)
  }, now)
  assert.equal(result.skipped.length, 5)
  assert.deepEqual(result.candidates, [])
  await assert.rejects(
    discoverMarkets(async () => ''),
    /No se encontraron/,
  )
})
