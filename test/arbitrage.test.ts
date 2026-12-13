import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { topCases, type MarketCase } from '../src/arbitrage.ts'

// Synthetic fixtures only. No live pages or accounts are contacted.
const asOf = '2026-12-13'
function fixture(id = 1, buyers = 150, changes: Partial<MarketCase> = {}): MarketCase {
  return {
    business: 'Sample ' + id,
    product: 'Reusable grocery bag',
    origin: 'Toronto',
    country: 'Canada',
    currency: 'CAD',
    amount: 35,
    buyers,
    unit: 'One bag',
    kind: 'sales',
    date: '2026-07-04',
    url: 'https://shop.sample.ca/products/' + id,
    quote: buyers + ' buyers at CAD 35',
    problem: 'Carrying groceries home on foot',
    transfer: 'Try at a local farmers market',
    destination: 'Austin, TX',
    risk: 'Local interest is unknown',
    ...changes,
  }
}

test('recognizes the exact quoted tier in Japanese, Chinese, Spanish and English', () => {
  for (const [quote, currency, amount, buyers, kind] of [
    ['9,800円 支援者：150人', 'JPY', 9800, 150, 'preorder'],
    ['9,800円 150人が購入', 'JPY', 9800, 150, 'sales'],
    ['支援者数 １５０人 ￥９，８００', 'JPY', 9800, 150, 'preorder'],
    ['447 apoyos de 455 disponibles a NT$ 1.780', 'TWD', 1780, 447, 'preorder'],
    ['NT$ 1,780 … 已被贊助 447 / 455 次', 'TWD', 1780, 447, 'preorder'],
    ['NT$ 2,580 … 已被贊助 44 次', 'TWD', 2580, 44, 'preorder'],
    ['38€ · 112 mecenas · Llibre físic', 'EUR', 38, 112, 'preorder'],
    ['NT$ 1,890 已有 325 人贊助', 'TWD', 1890, 325, 'preorder'],
    ['贊助人數：200人 1,199元', 'TWD', 1199, 200, 'preorder'],
    ['¥139.90 已有 1,050 人购买', 'CNY', 139.9, 1050, 'sales'],
    ['29,90 € · 1.205 compradores', 'EUR', 29.9, 1205, 'sales'],
    ['29,90 € 1\u202f205 compradores', 'EUR', 29.9, 1205, 'sales'],
    ['Mecenas: 210 · 1.229,50 EUR', 'EUR', 1229.5, 210, 'preorder'],
    ['US$1,240.50 · 300 customers', 'USD', 1240.5, 300, 'sales'],
    ['150 people pre-ordered at $35', 'USD', 35, 150, 'preorder'],
    ['35 buyers at CAD 35', 'CAD', 35, 35, 'sales'],
  ] as const) {
    const sample = fixture(1, buyers, { quote, currency, amount })
    assert.deepEqual(topCases([sample], asOf), [{ ...sample, kind }], quote)
  }
})

test('ignores views, reviews, units, campaign totals, mixed tiers and incorrect prices or buyer counts', () => {
  for (const quote of [
    'CAD 35, 150 excellent reviews',
    'CAD 35 · 150 customers rated it 5 stars',
    'CAD 35, 150 views',
    'CAD 35 · 150 sold',
    'CAD 35 150件',
    'CAD 35 or more · 150 backers',
    'CAD 35 · 80 apoyos de 150 disponibles',
    'CAD 35 · 150 total campaign backers',
    'CAD 35 · 100 buyers, CAD 55 · 150 buyers',
    'CAD 35 · 99 buyers and 150 buyers',
    'CAD 35 · 1500 buyers',
    'CAD 135 · 150 buyers',
    'CAD 35.95 · 150 buyers',
    'USD 35 · 150 buyers',
    'Only 35! 150 buyers',
    'CAD 35 · some very happy customers',
  ])
    assert.deepEqual(topCases([fixture(1, 150, { quote })], asOf), [], quote)
  const samePrice = fixture(1, 35, { quote: 'buyers: CAD 35' })
  assert.deepEqual(topCases([samePrice], asOf), [])
})

test('never promotes crowdfunding or an explicit preorder to a sale, even with a large audience', () => {
  const pledge = fixture(1, 10500, { url: 'https://www.kickstarter.com/projects/sample/product' })
  const campaign = fixture(2, 300, { businessUrl: 'https://www.makuake.com/project/fixture/' })
  const preorder = fixture(3, 900, { kind: 'preorder' })
  const sale = fixture(4, 30)
  const cases = [pledge, preorder, sale, campaign]
  const copy = structuredClone(cases)
  assert.deepEqual(topCases(cases, asOf), [
    sale,
    { ...pledge, kind: 'preorder' },
    preorder,
    { ...campaign, kind: 'preorder' },
  ])
  assert.deepEqual(cases, copy)
})

test('orders by buyers then recency, breaks ties consistently and never fills to ten with weak cases', () => {
  const first = fixture(1, 185)
  const second = fixture(2, 100, { date: '2026-09-12' })
  const third = fixture(3, 100, { date: '2026-08-17' })
  const fourth = fixture(4, 100, { date: '2026-08-17' })
  const rejected = fixture(5, 535, { quote: 'Many fans!' })
  assert.deepEqual(topCases([fourth, first, third, rejected, second], asOf), [first, second, third, fourth])
  const many = Array.from({ length: 12 }, (_, i) => fixture(i, 100 + i))
  assert.deepEqual(topCases(many, asOf), many.slice(2).reverse())
})

test('validates exact calendar days, leap years and inclusive two-year cutoff', () => {
  for (const date of [
    '2024-12-12',
    '2025-02-29',
    '2026-12-14',
    '2026-00-01',
    '2026-01',
    '2026-12-01T00:00Z',
  ]) {
    assert.deepEqual(topCases([fixture(1, 150, { date })], asOf), [], date)
  }
  for (const [date, today] of [
    ['2024-12-13', asOf],
    [asOf, asOf],
    ['2022-02-28', '2024-02-29'],
    ['2024-02-29', '2026-02-28'],
  ]) {
    const sample = fixture(1, 150, { date })
    assert.deepEqual(topCases([sample], today), [sample])
  }
  assert.deepEqual(topCases([fixture()], '2026-11-31'), [])
})

test('requires distinct cities while allowing a transfer within the US and preserving local uncertainty', () => {
  for (const [origin, destination] of [
    ['Austin', 'Austin, TX'],
    ['New York City', 'NYC'],
    ['Nueva York', 'New York, NY'],
    ['Miami', 'USA'],
  ]) {
    assert.deepEqual(topCases([fixture(1, 150, { origin, destination })], asOf), [])
  }
  const sample = fixture(1, 150, { country: 'USA', origin: 'Miami, FL' })
  assert.deepEqual(topCases([sample], asOf), [sample])
})

test('deduplicates business and product or tracked source URL only after ranking', () => {
  const tracked = fixture(1, 100, {
    url: 'https://www.shop.sample.ca/products/2/?utm_source=test&fbclid=abc#top',
  })
  const winner = fixture(2, 500)
  const same = fixture(3, 200, { business: 'Sámple-2', product: 'Reusable Grocery Bag!' })
  const different = fixture(4, 100, { url: winner.url + '?tier=2' })
  assert.deepEqual(topCases([same, tracked, winner, different], asOf), [winner, different])
})

test('rejects invalid source links, incomplete facts and unsafe values', () => {
  for (const url of [
    'localhost',
    'http://localhost:3000/products',
    'https://127.0.0.1/item',
    'https://[::1]/',
    'https://intranet.local/a',
    'https://shop.example.org/a',
    'javascript:alert(1)',
    'https://user:pass@shop.sample.ca',
  ]) {
    assert.deepEqual(topCases([fixture(1, 150, { url })], asOf), [], url)
    assert.deepEqual(topCases([fixture(1, 150, { businessUrl: url })], asOf), [], url)
  }
  for (const changes of [
    { quote: '' },
    { problem: ' ' },
    { risk: '\n' },
    { transfer: '' },
    { unit: '' },
    { amount: 0 },
    { amount: NaN },
    { amount: Infinity },
    { buyers: 4.6 },
    { buyers: -10 },
    { buyers: 0 },
    { currency: 'XYZ', quote: 'XYZ 35, 150 buyers' },
  ])
    assert.deepEqual(topCases([fixture(1, 150, changes)], asOf), [])
})
