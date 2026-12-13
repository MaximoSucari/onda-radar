import assert from 'node:assert/strict'
import { test } from 'node:test'
import { monidSearch } from '../server/monid.ts'

const key = 'example-key-for-tests-only'
const query = 'pottery studio'
const completed = (output: unknown) =>
  Response.json({ status: 'COMPLETED', providerResponse: { httpStatus: 200 }, output })

test('Monid rechaza claves o términos vacíos y rutas no permitidas antes de llamar a la red', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', async () => completed([]))
  assert.equal((await monidSearch('Reddit', query, '  ')).state, 'auth')
  assert.equal((await monidSearch('TikTok', '  ', key)).state, 'error')
  // @ts-expect-error The runtime must reject an invalid value, even from an untyped caller.
  assert.equal((await monidSearch('toString', query, key)).state, 'error')
  assert.equal(network.mock.callCount(), 0)
})

test('Monid realiza un POST por plataforma con el proveedor sft y solo sus tres búsquedas gratuitas', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', async () => completed({ items: [] }))
  for (const platform of ['Reddit', 'TikTok', 'YouTube'] as const) {
    const result = await monidSearch(platform, ' ' + query + ' ', key)
    assert.deepEqual(result, { state: 'ok', items: [] })
    const [url, opts] = network.mock.calls.at(-1)!.arguments
    assert.equal(url, 'https://api.monid.ai/v1/run')
    assert.equal(opts?.method, 'POST')
    assert.equal(opts?.redirect, 'error')
    assert.ok(opts?.signal instanceof AbortSignal)
    assert.equal(new Headers(opts.headers).get('Authorization'), 'Bearer ' + key)
    assert.equal(new Headers(opts.headers).get('Content-Type'), 'application/json')
    assert.deepEqual(JSON.parse(String(opts.body)), {
      provider: 'sft',
      endpoint: '/free/' + platform.toLowerCase() + '/search',
      input: {
        query,
        limit: 10,
        ...(platform === 'TikTok' ? { postedWithin: 'this-week', sortBy: 'most-liked' } : {}),
      },
    })
  }
  assert.equal(network.mock.callCount(), 3)
})

test('Reddit usa el enlace a la publicación, deduplica y evita importar perfiles o datos de contacto', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    completed({
      items: [
        {
          title: 'Pottery cafe',
          url: 'https://other.example/contact',
          permalink: '/r/crafts/comments/abcd123/some_slug/?utm_source=ig',
          text: '<b>Come today</b> @someone https://shop.example private@example.org +1 202-555-0142 u/reddituser',
          postedAt: '2026-12-13T09:30:00-05:00',
          upvotes: 42,
          comments: 0,
          author: { name: 'private', email: 'private@example.org' },
        },
        { title: 'Same topic', url: 'https://redd.it/abcd123' },
      ],
    }),
  )
  assert.deepEqual(await monidSearch('Reddit', query, key), {
    state: 'ok',
    items: [
      {
        title: 'Pottery cafe',
        description: 'Come today',
        url: 'https://www.reddit.com/comments/abcd123/',
        date: '2026-12-13T14:30:00.000Z',
        likes: 42,
        comments: 0,
      },
    ],
  })
})

test('TikTok conserva la descripción pública como título y normaliza país y métricas sin inventar fechas', async (t) => {
  const url = 'https://www.tiktok.com/@pottery.studio/video/1234567890123456789'
  t.mock.method(globalThis, 'fetch', async () =>
    completed({
      videos: [
        {
          caption: 'Clay wheel bar',
          url: url + '?share_id=123',
          author: { handle: 'private' },
          region: 'us',
          views: '3456',
          comments: null,
          likes: 12,
          postedAt: 'today',
        },
        { title: 'Private', url: 'https://www.tiktok.com/@private' },
      ],
    }),
  )
  assert.deepEqual(await monidSearch('TikTok', query, key), {
    state: 'ok',
    items: [
      {
        title: 'Clay wheel bar',
        url,
        region: 'US',
        views: 3456,
        likes: 12,
      },
    ],
  })
})

test('YouTube mantiene el identificador de video, descarta campos privados y no acepta URLs apócrifas', async (t) => {
  const id = 'example-123'
  const title = 'Ceramics pop-up'
  const url = 'https://www.youtube.com/watch?v=' + id
  t.mock.method(globalThis, 'fetch', async () =>
    completed([
      {
        title,
        description: 'Bring a friend',
        channel: { name: 'private' },
        url: 'https://youtu.be/' + id + '?si=tracking',
        views: 17,
        likes: -4,
        comments: null,
      },
      { title, url: 'https://www.youtube.com/shorts/' + id },
      { title, url: url + '&list=abc' },
      { title, url: 'javascript:alert(1)' },
      { title, url: 'https://www.youtube.com.evil.example/watch?v=' + id },
      { title, url: 'https://login@youtube.com/watch?v=' + id },
      { title, url: 'https://redd.it/abc123' },
      { title: key, url: 'https://youtu.be/private_123' },
    ]),
  )
  assert.deepEqual(await monidSearch('YouTube', query, key), {
    state: 'ok',
    items: [{ title, url, description: 'Bring a friend', views: 17 }],
  })
})

test('Monid informa errores de cuota o autenticación aunque la ejecución HTTP haya finalizado y nunca reintenta', async (t) => {
  const cases = [
    [401, { message: key }, 'auth'],
    [403, {}, 'auth'],
    [402, {}, 'limited'],
    [429, {}, 'limited'],
    [200, { status: 'COMPLETED', providerResponse: { httpStatus: 429, error: { message: key } } }, 'limited'],
    [
      200,
      { status: 'COMPLETED', providerResponse: { httpStatus: 400, error: { code: 'RATE_LIMITED' } } },
      'limited',
    ],
    [200, { status: 'FAILED', message: key }, 'error'],
    [202, { status: 'RUNNING' }, 'error'],
    [200, { status: 'COMPLETED', output: { unknown: key } }, 'error'],
    [200, { output: { items: [null, { title: 'no link' }] } }, 'error'],
  ] as const
  const network = t.mock.method(globalThis, 'fetch', async () => completed([]))
  for (const [status, body, state] of cases) {
    network.mock.mockImplementation(async () => Response.json(body, { status }))
    const result = await monidSearch('YouTube', query, key)
    assert.equal(result.state, state)
    assert.deepEqual(result.items, [])
    assert.ok(result.reason)
    assert.ok(!JSON.stringify(result).includes(key))
  }
  assert.equal(network.mock.callCount(), cases.length)
})

test('El límite de tiempo y las respuestas malformadas no exponen la clave ni el error de red', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', async () => new Response('not JSON ' + key))
  assert.equal((await monidSearch('Reddit', query, key)).state, 'error')
  t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort())
  network.mock.mockImplementation(async () => {
    throw new Error(key)
  })
  const result = await monidSearch('TikTok', query, key)
  assert.equal(result.state, 'error')
  assert.match(result.reason!, /tiempo/)
  assert.ok(!JSON.stringify(result).includes(key))
})

test('El 404 de Reddit solo es una búsqueda vacía con una ejecución completa y not_found', async (t) => {
  const result = (code: string) =>
    Response.json(
      {
        status: 'COMPLETED',
        resultCount: 0,
        providerResponse: { httpStatus: 404, error: { error: { code } } },
      },
      { status: 404 },
    )
  let code = 'not_found'
  t.mock.method(globalThis, 'fetch', async () => result(code))
  assert.deepEqual(await monidSearch('Reddit', query, key), { state: 'ok', items: [] })
  assert.equal((await monidSearch('TikTok', query, key)).state, 'error')
  code = 'unavailable'
  assert.equal((await monidSearch('Reddit', query, key)).state, 'error')
})
