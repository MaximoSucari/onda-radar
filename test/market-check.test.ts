import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { checkMarkets } from '../server/market-check.ts'

const jp = { url: 'https://camp-fire.jp/projects/123/view', currency: 'JPY', amount: 13800, buyers: 103 }
const es = {
  url: 'https://www.verkami.com/locale/es/projects/123-book',
  currency: 'EUR',
  amount: 39,
  buyers: 99,
}
const tw = { url: 'https://www.zeczec.com/projects/bag', currency: 'TWD', amount: 1880, buyers: 430 }

function campfire(price: string, supporters: number) {
  return (
    '<div class="info-area svelte-xyz">' +
    '<div class="header"><p class="price svelte-xyz">' +
    price +
    '<span>円</span></p></div>' +
    '<p class="description-summary">一般販売予定価格 18,000円</p>' +
    '<div class="patrons-ship"><p class="patrons">支援者：' +
    supporters +
    '人</p></div></div>'
  )
}
function verkami(price: string, supporters: number) {
  return (
    '<div class="reward__header"><div class="reward__amount heading">' +
    price +
    '&nbsp;&euro;</div><div class="reward__backers heading">Destacada / ' +
    supporters +
    ' mecenas</div></div>'
  )
}
const zeczec =
  '<b>贊助人數：900</b>' +
  '<p>NT$ 1,880 68 折</p><p>預定售價 NT$ 2,680 ，現省 NT$ 800</p><p>剩餘 20 份 已被贊助 430 / 450 次</p>' +
  '<p>NT$ 2,880 58 折</p><p>預定售價 NT$ 4,480 ，現省 NT$ 1,600</p><p>已被贊助 34 次</p>'

function page(html: string) {
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
}

async function verify(target: typeof tw, html: string) {
  return (await checkMarkets([target], async () => page(html)))[target.url]
}

test('reads a single named reward on each platform and preserves the observed amounts', async () => {
  for (const [target, html] of [
    [jp, campfire('13,800', 103)],
    [es, verkami('39,00', 99)],
    [tw, zeczec],
    [{ ...tw, buyers: 34, amount: 2880 }, zeczec],
  ] as const) {
    const result = await verify(target, html)
    assert.deepEqual(result, {
      status: 'ok',
      code: 200,
      checkedAt: new Date(result.checkedAt).toISOString(),
      currency: target.currency,
      amount: target.amount,
      buyers: target.buyers,
    })
  }
})

test('never combines adjacent tiers, retail prices, stock, total backers or the capacity of a reward', async () => {
  for (const [target, html] of [
    [jp, campfire('13,800', 3) + campfire('12,900', 103)],
    [{ ...jp, amount: 18000 }, campfire('13,800', 103)],
    [es, verkami('39', 33) + verkami('80', 99)],
    [{ ...es, currency: 'USD' }, verkami('39', 99)],
    [{ ...tw, amount: 2680 }, zeczec],
    ...[900, 20, 450, 34].map((buyers) => [{ ...tw, buyers }, zeczec] as const),
  ] as const) {
    const result = await verify(target, html)
    assert.equal(result.status, 'changed')
    assert.equal(result.code, 200)
    assert.equal(result.amount, undefined)
    assert.equal(result.buyers, undefined)
  }
})

test('marks incomplete, hidden, oversized, blocked and unreadable evidence unavailable', async () => {
  const matching = campfire('13,800', 103)
  const incomplete =
    '<div class="info-area"><p class="price">13,800円</p></div>' +
    '<div class="info-area"><p class="patrons">支援者：103人</p></div>'
  for (const html of [
    incomplete,
    '<script>' + matching + '</script>',
    '<!--' + matching + '-->',
    '<template>' + matching + '</template>',
    '<title>Access denied</title>',
    matching + ' '.repeat(2 * 1024 * 1024),
  ])
    assert.equal((await verify(jp, html)).status, 'unavailable')
  for (const code of [302, 403, 404, 429, 500]) {
    const result = await checkMarkets(
      [jp],
      async () =>
        new Response(matching, {
          status: code,
          headers: { 'content-type': 'text/html', location: 'https://untrusted.invalid/' },
        }),
    )
    assert.equal(result[jp.url].status, 'unavailable')
    assert.equal(result[jp.url].code, code)
  }
  const failure = await checkMarkets([jp, es], async (url) => {
    if (url === jp.url) throw new Error('private network details')
    return page(verkami('39', 99))
  })
  assert.equal(failure[jp.url].status, 'unavailable')
  assert.doesNotMatch(JSON.stringify(failure), /private network details/)
  assert.equal(failure[es.url].status, 'ok')
})

test('sends one request for a public campaign and rejects unknown hosts, private routes and redirects', async () => {
  const calls: string[] = []
  const unsafe = [
    'http://www.zeczec.com/projects/bag',
    'https://127.0.0.1/projects/bag',
    'https://www.zeczec.com.evil.test/projects/bag',
    'https://camp-fire.jp@evil.test/projects/123/view',
    'https://www.verkami.com/users/123',
    'https://www.zeczec.com/projects/../account',
    'https://camp-fire.jp/projects/123/view?token=hidden',
    'https://www.zeczec.com:8443/projects/bag',
  ]
  const result = await checkMarkets([tw, tw, ...unsafe.map((url) => ({ ...tw, url }))], async (url, init) => {
    calls.push(url)
    assert.equal(init.credentials, 'omit')
    assert.equal(init.redirect, 'manual')
    assert.ok(init.signal)
    return page(zeczec)
  })
  assert.deepEqual(calls, [tw.url])
  assert.equal(result[tw.url].status, 'ok')
  for (const url of unsafe) assert.equal(result[url].status, 'unavailable')
})
