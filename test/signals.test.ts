import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { editorial, signals } from '../server/signals.ts'

const rss =
  '<rss><channel><item><title>Río &amp; sol</title><pubDate>Sun, 13 Dec 2026 05:30:00 -0800</pubDate></item></channel></rss>'

function setToken(t: TestContext, value = 'test_token') {
  const previous = process.env.MELI_ACCESS_TOKEN
  process.env.MELI_ACCESS_TOKEN = value
  t.after(() => {
    if (previous === undefined) delete process.env.MELI_ACCESS_TOKEN
    else process.env.MELI_ACCESS_TOKEN = previous
  })
}

test('Google Trends conserva la región y la hora UTC sin depender de Mercado Libre', async (t) => {
  setToken(t, ' ')
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(rss))
  const { feeds } = await signals()
  assert.deepEqual(
    feeds.map((f) => f.state),
    ['ok', 'ok', 'ok', 'unconfigured'],
  )
  assert.equal(mock.mock.callCount(), 3)
  for (const [index, geo] of ['AR-C', 'US-FL', 'BR-RJ'].entries()) {
    const [url, options] = mock.mock.calls[index]!.arguments
    assert.equal(url, `https://trends.google.com/trending/rss?geo=${geo}`)
    assert.ok(options?.signal instanceof AbortSignal)
    const item = feeds[index]!.items[0]!
    assert.equal(item.title, 'Río & sol')
    assert.equal(item.date, '2026-12-13T13:30:00.000Z')
    assert.equal(new URL(item.url).searchParams.get('geo'), geo)
    assert.equal(new URL(item.url).searchParams.get('q'), item.title)
  }
})

test('El token se usa solo para consultar la categoría de trajes de baño', async (t) => {
  setToken(t)
  const link = 'https://listado.mercadolibre.com.ar/bikini#trend'
  const mock = t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.includes('mercadolibre')
      ? Response.json([{ keyword: 'bikini', url: link }])
      : new Response(
          '<rss><channel><item><title>0123</title></item><item><title>sol</title></item></channel></rss>',
        ),
  )
  const pending = signals()
  assert.equal(mock.mock.callCount(), 4, 'todas las solicitudes deben iniciarse en paralelo')
  const { feeds } = await pending
  for (const call of mock.mock.calls) {
    const [url, options] = call.arguments
    const auth = new Headers(options?.headers).get('authorization')
    assert.equal(
      auth,
      url === 'https://api.mercadolibre.com/trends/MLA/MLA430281' ? 'Bearer test_token' : null,
    )
    assert.equal(options?.method, 'GET')
    assert.equal(options?.redirect, 'error')
  }
  assert.deepEqual(
    feeds[0]!.items.map((item) => item.title),
    ['0123', 'sol'],
  )
  assert.deepEqual(feeds[3]!.items, [{ title: 'bikini', url: link }])
  assert.ok(!JSON.stringify(feeds).includes('test_token'))
})

test('Las fallas de red, HTTP o formato quedan aisladas por fuente', async (t) => {
  setToken(t)
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.includes('US-FL')) throw new DOMException('Timeout', 'TimeoutError')
    if (url.includes('BR-RJ')) return new Response('<html>error</html>')
    if (url.includes('mercadolibre')) return new Response('error', { status: 403 })
    return new Response(rss)
  })
  const { feeds } = await signals()
  assert.deepEqual(
    feeds.map((f) => f.state),
    ['ok', 'error', 'error', 'error'],
  )
  assert.deepEqual(
    feeds.map((f) => f.items.length),
    [1, 0, 0, 0],
  )
})

test('Mercado Libre distingue un listado vacío de enlaces ajenos al marketplace', async (t) => {
  setToken(t)
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json([]))
  assert.equal((await signals()).feeds[3]!.state, 'ok')
  mock.mock.mockImplementation(async () =>
    Response.json([{ keyword: 'x', url: 'https://falsomercadolibre.com.ar/x' }]),
  )
  assert.equal((await signals()).feeds[3]!.state, 'error')
})

const article = (link: string, tags = '') => `<item>
  <title><![CDATA[<b>  Moda </b> de praia]]></title>
  <link>${link}</link><pubDate>2026-12-13T10:08:00-03:00</pubDate>${tags}
</item>`
const feed = (items: string) => new Response(`<rss><channel><title>Moda</title>${items}</channel></rss>`)

test('Los tres medios se consultan en paralelo y entregan títulos, fechas y hasta 15 categorías en texto plano', async (t) => {
  const categories = Array.from({ length: 18 }, (_, i) => `<category>tema ${i}</category>`).join('')
  const tags =
    '<category><![CDATA[<i>crochê</i>]]></category><category>crochê</category><category>C&#038;A</category>' +
    categories
  const mock = t.mock.method(globalThis, 'fetch', async (url: string) => {
    const { origin } = new URL(url)
    return feed(article(origin + '/nota', url.includes('tn.com.ar') ? '' : tags))
  })
  const pending = editorial()
  assert.equal(mock.mock.callCount(), 3)
  const { feeds } = await pending
  assert.deepEqual(
    feeds.map((f) => f.name),
    ['ELLE Brasil', 'CLAUDIA', 'TN Estilo'],
  )
  assert.deepEqual(
    feeds.map((f) => f.state),
    ['ok', 'ok', 'ok'],
  )
  assert.deepEqual(feeds[2]!.items, [
    {
      title: 'Moda de praia',
      url: 'https://tn.com.ar/nota',
      date: '2026-12-13T13:08:00.000Z',
    },
  ])
  assert.equal(feeds[0]!.items[0]!.tags?.length, 15)
  assert.deepEqual(feeds[1]!.items[0]!.tags?.slice(0, 2), ['crochê', 'C&A'])
})

test('Se descartan artículos sin título, sin fecha válida o con enlaces fuera del origen esperado', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const { origin } = new URL(url)
    const valid = article(origin + '/ok', '<category>Moda</category>')
    return feed(
      [
        article(origin + '.example.org/nota'),
        article('javascript:alert(1)'),
        article('blob:' + origin + '/nota'),
        article(origin.replace('https:', 'http:')),
        article(origin.replace('https://', 'https://a@')),
        valid.replace('2026-12-13T10:08:00-03:00', 'ayer'),
        valid.replace('<b>  Moda </b> de praia', ' '),
        valid,
      ].join(''),
    )
  })
  for (const source of (await editorial()).feeds) {
    assert.equal(source.items.length, 1)
    assert.equal(source.items[0]!.url, new URL('/ok', source.url).href)
    assert.deepEqual(source.items[0]!.tags, ['Moda'])
  }
})

test('Una respuesta editorial inválida o caída queda aislada de un canal sin noticias', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.includes('elle.com.br')) return feed(article('https://tn.com.ar/otra-fuente'))
    if (url.includes('claudia.abril.com.br')) return new Response('error', { status: 500 })
    return feed('')
  })
  const { feeds } = await editorial()
  assert.deepEqual(
    feeds.map((f) => f.state),
    ['error', 'error', 'ok'],
  )
  assert.ok(feeds.every((f) => !f.items.length))
})
