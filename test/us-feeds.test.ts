import assert from 'node:assert/strict'
import { test } from 'node:test'
import { usFeeds } from '../server/us-feeds.ts'

const now = Date.parse('2026-12-13T15:00:00Z')
const day = 86_400_000
const rss = (items: string) => new Response(`<rss><channel><title>News</title>${items}</channel></rss>`)
const story = (url: string, date: string, title = 'New item') => `<item>
  <title>${title}</title><link>${url}</link><pubDate>${date}</pubDate>
  <description><![CDATA[<img src="ignore">It&#8217;s a <b>test</b> &amp; more<script>unwanted content</script>]]></description>
</item>`

test('Fuentes de EE. UU. limitan concurrencia, resultados y ventana de publicación', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now })
  let active = 0
  let peak = 0
  const mock = t.mock.method(globalThis, 'fetch', async (url: string) => {
    const { origin } = new URL(url)
    peak = Math.max(peak, ++active)
    await Promise.resolve()
    active--
    const rows = Array.from({ length: 16 }, (_, i) =>
      story(origin + '/' + i, new Date(now - i * day).toUTCString()),
    )
    return rss(rows.reverse().join(''))
  })
  const feeds = await usFeeds()
  assert.ok(peak > 1 && peak <= 6)
  assert.ok(new Set(feeds.map((f) => f.sector)).size >= 12)
  assert.equal(new Set(feeds.map((f) => f.url)).size, mock.mock.callCount())
  for (const call of mock.mock.calls) {
    const [url, init] = call.arguments
    assert.match(String(url), /^https:\/\//)
    assert.equal(init?.method, 'GET')
    assert.equal(init?.redirect, 'error')
    assert.ok(init?.signal instanceof AbortSignal)
  }
  for (const feed of feeds) {
    assert.equal(feed.state, 'ok')
    assert.equal(feed.items.length, 12)
    assert.equal(feed.items[0]!.url, new URL('/0', feed.url).href)
    assert.equal(feed.items.at(-1)!.date, new Date(now - 11 * day).toISOString())
  }
})

test('RSS limpia HTML, valida enlaces y deduplica por artículo conservando la nota más reciente', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now })
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const { origin, hostname } = new URL(url)
    const stamp = new Date(now).toISOString()
    const oldest = new Date(now - 45 * day).toISOString()
    return rss(
      [
        story(origin + '/nota#datos', oldest),
        story(origin + '/nota?utm_source=feed', stamp, '<![CDATA[<i>Tips</i> &amp; ideas]]>'),
        story(origin + '/oldest', oldest),
        story(origin + '/old', new Date(now - 45 * day - 1).toISOString()),
        story(origin + '/future', new Date(now + 1).toISOString()),
        story(origin + '/bad', 'unknown'),
        story(origin + '/empty', stamp, ' '),
        story('http://' + hostname + '/no', stamp),
        story('https://user@' + hostname + '/no', stamp),
        story(origin + '.invalid/no', stamp),
        story('blob:' + origin + '/no', stamp),
        story('javascript:alert(1)', stamp),
      ].join(''),
    )
  })
  for (const feed of await usFeeds()) {
    assert.equal(feed.items.length, 2)
    assert.deepEqual(feed.items[0], {
      title: 'Tips & ideas',
      url: new URL('/nota', feed.url).href,
      date: new Date(now).toISOString(),
      description: 'It’s a test & more',
    })
    assert.equal(feed.items[1]!.url, new URL('/oldest', feed.url).href)
  }
})

test('Atom elige el enlace de la nota, recorta el resumen y distingue publicación de actualización', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now })
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const { origin } = new URL(url)
    return new Response(`<feed xmlns="http://www.w3.org/2005/Atom"><title>Today</title>
      <entry><title type="html">&lt;b&gt;News&lt;/b&gt;</title>
        <link rel="self" href="${origin}/feed"/>
        <link rel="alternate" href="${origin}/story"/>
        <published>2026-12-13T09:00:00-05:00</published><updated>2026-12-13T14:55:00Z</updated>
        <summary type="html">${'x'.repeat(350)}</summary>
      </entry>
      <entry><title>Old</title><link href="${origin}/old"/>
        <published>2024-09-01T00:00:00Z</published><updated>2026-12-12T00:00:00Z</updated>
      </entry>
      <entry><title>No summary</title><link href="${origin}/another"/><updated>2026-12-01T00:00:00Z</updated></entry>
    </feed>`)
  })
  for (const feed of await usFeeds()) {
    assert.deepEqual(feed.items, [
      {
        title: 'News',
        url: new URL('/story', feed.url).href,
        date: '2026-12-13T14:00:00.000Z',
        description: 'x'.repeat(260),
      },
      { title: 'No summary', url: new URL('/another', feed.url).href, date: '2026-12-01T00:00:00.000Z' },
    ])
  }
})

test('Errores de red, HTTP y XML no interrumpen los otros medios', async (t) => {
  let index = 0
  t.mock.method(globalThis, 'fetch', async () => {
    switch (index++) {
      case 0:
        throw new DOMException('Timeout', 'TimeoutError')
      case 1:
        return new Response('error', { status: 503 })
      case 2:
        return new Response('<html>not a feed</html>')
      case 3:
        return new Response('<rss><channel>')
      case 4:
        return new Response('<!DOCTYPE rss><rss><channel><title>skip</title></channel></rss>')
      default:
        return rss('')
    }
  })
  const feeds = await usFeeds()
  assert.ok(feeds.slice(0, 5).every((f) => f.state === 'error'))
  assert.ok(feeds.slice(5).every((f) => f.state === 'ok'))
  assert.ok(feeds.every((f) => f.items.length === 0))
})
