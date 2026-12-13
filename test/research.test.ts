import assert from 'node:assert/strict'
import { test } from 'node:test'
import { budget, collect, runSocial, selectPool } from '../server/research.ts'
import {
  planQueries,
  synthesize,
  validateIdeas,
  type Candidate,
  type Generator,
} from '../server/synthesis.ts'

const hour = 3_600_000
const now = Date.parse('2026-12-13T18:00:00Z')
const ago = (ms: number) => new Date(now - ms).toISOString()
const sectors = [
  'Cocina',
  'Hogar',
  'Viajes',
  'Mascotas',
  'Jardinería',
  'Música',
  'Deporte',
  'Arte',
  'Juegos',
  'Eventos',
  'Camping',
]
const items = [
  'silicone lids',
  'foldable basket',
  'zippered pouch',
  'pet carrier',
  'garden gloves',
  'guitar strap',
  'yoga mat',
  'canvas bag',
  'puzzle trays',
  'embroidered cap',
  'camping blanket',
]
const topics = sectors.map((sector, i) => ({ sector, term: items[i] }))
const signals: Candidate[] = sectors.map((sector, i) => ({
  sector,
  id: 'id' + i,
  title: 'How to choose ' + items[i],
  channel: 'RSS',
  source: 'Medio ' + i,
  url: 'https://example.org/news/' + i,
  date: ago(hour),
  description: 'Contexto de la noticia. '.repeat(12),
}))
const proposals = signals.slice(0, 10).map((s, i) => ({
  title: 'Producto para ' + s.sector,
  sector: s.sector,
  kind: 'Producto',
  price: 15 + i,
  customer: 'Aficionados de EE. UU.',
  problem: 'Faltan opciones cerca.',
  offer: 'Artículo de tela lavable.',
  rationale: 'La nota compara opciones del producto. Falta validar la demanda.',
  pricing: 'Por unidad, sujeto a cotizar flete y devoluciones.',
  pilot: 'Probar un video en TikTok y seguir si se logran 5 carritos cada cien visitas.',
  risk: 'El envío puede ser caro.',
  en: items[i],
  hook: 'See how this works.',
  sourcing: items[i] + ' wholesale USA',
  citations: [s.id],
}))
const noop = () => {}

test('El límite de 50 es móvil y el tope de 200 se reinicia a medianoche UTC', () => {
  const stamps = (length: number, ms: number) => Array<number>(length).fill(ms)
  assert.equal(budget([], now), 50)
  assert.equal(budget(stamps(50, now - hour + 1), now), 0)
  assert.equal(budget(stamps(50, now - hour), now), 50)
  assert.equal(budget(stamps(199, now - 2 * hour), now), 1)
  assert.equal(budget(stamps(200, now - 2 * hour), now), 0)
  const midnight = Date.parse('2026-12-14T00:00:00Z')
  assert.equal(budget(stamps(200, now), midnight), 50)
  assert.equal(budget([...stamps(195, now), ...stamps(5, midnight - 1)], midnight), 45)
  assert.equal(budget(stamps(200, midnight), midnight + 2 * hour), 0)
})

test('La recolección admite 45 días hacia atrás y descarta fechas futuras, títulos vacíos y enlaces inseguros', () => {
  const base = signals[0]!
  const cutoff = 45 * 24 * hour
  const records = collect(
    [
      { ...base, date: undefined },
      { ...base, date: 'sin fecha' },
      { ...base, date: ago(-1) },
      { ...base, date: ago(cutoff + 1) },
      { ...base, title: ' ' },
      { ...base, sector: '' },
      { ...base, url: 'javascript:alert(1)' },
      { ...base, url: 'https://user:pass@example.org/' },
      { ...base, url: 'http://example.org/' },
      { ...base, date: ago(cutoff) },
    ],
    'Web',
    new Set(),
    now,
  )
  assert.equal(records.length, 1)
  assert.equal(records[0]!.date, ago(cutoff))
  assert.equal(records[0]!.channel, 'Web')
  assert.equal(records[0]!.url, base.url)
})

test('La misma publicación cuenta una vez aunque cambien canal, rastreo, título o formato de Reddit', () => {
  const seen = new Set<string>()
  const base = { ...signals[0]!, title: 'How to start a neighborhood tool library' }
  const [first] = collect(
    [{ ...base, url: base.url + '?utm_source=test&fbclid=abc#section' }],
    'RSS',
    seen,
    now,
  )
  assert.equal(first!.url, base.url)
  assert.equal(
    collect(
      [
        { ...base, title: 'Otro titular' },
        { ...base, url: 'https://example.org/reprint' },
      ],
      'Web',
      seen,
      now,
    ).length,
    0,
  )
  const post = {
    ...signals[1]!,
    title: 'Craft ideas',
    url: 'https://www.reddit.com/r/crafts/comments/abc123/example/',
  }
  assert.equal(
    collect([post, { ...post, url: 'https://www.reddit.com/comments/abc123/' }], 'Monid', seen, now).length,
    1,
  )
  assert.equal(collect([{ ...signals[1]!, url: base.url + '?id=2' }], 'Web', seen, now).length, 1)
})

test('Sin clave o consultas válidas se informa el estado de las tres redes sin consumir cuota', async () => {
  const forbidden = async () => assert.fail('No corresponde reservar cuota ni buscar')
  for (const [list, key, state] of [
    [topics, '', 'unconfigured'],
    [[], 'fake', 'error'],
  ] as const) {
    const result = await runSocial([...list], key, new Set(), noop, forbidden, forbidden)
    assert.deepEqual(result.items, [])
    assert.deepEqual(result.sources.map((s) => s.name).sort(), ['Reddit', 'TikTok', 'YouTube'])
    assert.ok(result.sources.every((s) => s.state === state && s.count === 0))
  }
})

test('Una denegación de acceso o cuota en la primera búsqueda frena el resto', async () => {
  for (const state of ['auth', 'limited'] as const) {
    let reservations = 0,
      calls = 0
    const result = await runSocial(
      topics,
      'fake',
      new Set(),
      noop,
      async () => {
        reservations++
        return true
      },
      async () => {
        calls++
        return { state, items: [] }
      },
    )
    assert.equal(calls, 1)
    assert.equal(reservations, 1)
    assert.equal(result.sources[0]!.state, state)
    assert.deepEqual(result.items, [])
  }
})

test('Un límite remoto posterior a la primera búsqueda impide abrir otra tanda', async () => {
  let calls = 0
  const result = await runSocial(
    topics,
    'fake',
    new Set(),
    noop,
    async () => true,
    async () => ({ state: ++calls === 2 ? 'limited' : 'ok', items: [] }),
  )
  assert.ok(result.sources.some((s) => s.state === 'limited'))
  assert.ok(calls <= 5, 'solo deben completarse las búsquedas que ya estaban en curso')
})

test('Cada consulta social requiere reserva y el agotamiento local interrumpe incluso una tanda parcial', async () => {
  let available = 2,
    calls = 0
  const result = await runSocial(
    topics,
    'fake',
    new Set(),
    noop,
    async () => available-- > 0,
    async () => {
      calls++
      return { state: 'ok', items: [] }
    },
  )
  assert.equal(calls, 2)
  assert.deepEqual(
    result.sources.map((s) => s.state),
    ['ok', 'ok', 'limited'],
  )
})

test('Se consultan diez temas en tres plataformas con concurrencia acotada y una sola copia de cada fuente', async (t) => {
  t.mock.method(Date, 'now', () => now)
  let reserved = 0,
    active = 0,
    peak = 0
  const calls: string[] = []
  const result = await runSocial(
    topics,
    'fake',
    new Set(),
    noop,
    async () => {
      reserved++
      return true
    },
    async (platform, term, token) => {
      assert.equal(token, 'fake')
      assert.ok(reserved > calls.length)
      calls.push(platform + '-' + term)
      active++
      peak = Math.max(peak, active)
      await Promise.resolve()
      active--
      const post = { title: platform, url: 'https://example.org/' + platform, date: ago(hour) }
      return { state: 'ok', items: [post, { ...post, url: post.url + '/old', date: ago(46 * 24 * hour) }] }
    },
  )
  assert.equal(reserved, 30)
  assert.equal(calls.length, 30)
  assert.deepEqual(
    new Set(calls),
    new Set(topics.slice(0, 10).flatMap((q) => ['TikTok', 'Reddit', 'YouTube'].map((p) => p + '-' + q.term))),
  )
  assert.ok(peak <= 4)
  assert.equal(result.items.length, 3)
  assert.equal(
    result.sources.reduce((n, s) => n + s.count, 0),
    3,
  )
  assert.ok(result.items.every((s) => s.channel === 'Monid' && s.sector === topics[0]!.sector))
})

test('El plan descarta operadores, términos duplicados y rubros ausentes antes de gastar cuota', async () => {
  const invalid = [
    '',
    'single',
    'site:example.org tool',
    'one two three four five six seven',
    '#hashtag shop',
  ]
  const generate: Generator = async (_, data) => {
    assert.deepEqual(
      data,
      signals.map((s) => [s.sector, s.title, s.description?.slice(0, 100)]),
    )
    return {
      queries: [
        ...invalid.map((term) => ({ sector: sectors[0], term })),
        { sector: 'Otro', term: 'unknown industry' },
        topics[0],
        { sector: sectors[0], term: 'customer problem' },
        { sector: sectors[1], term: topics[0]!.term.toUpperCase() },
        ...topics.slice(1),
      ],
    }
  }
  assert.deepEqual(await planQueries(signals, generate), topics.slice(0, 10))
})

test('Reddit busca el artículo y los videos su uso. Se conservan búsquedas de productos del mismo rubro', async () => {
  const sector = 'Indumentaria'
  const queries = await planQueries([{ ...signals[0], sector }], async () => ({
    queries: [
      { sector, term: 'puffer jacket', video: 'puffer jacket try on' },
      { sector, term: 'jackets puffer', video: 'puffer jacket review' },
      { sector, term: 'velvet skirt', video: 'unrelated item review' },
      { sector, term: 'canvas tote', video: 'canvas tote site:bad' },
      { sector, term: 'fashion planner' },
      { sector, term: 'viral things' },
    ],
  }))
  assert.deepEqual(queries, [
    { sector, term: 'puffer jacket', video: 'puffer jacket try on' },
    { sector, term: 'velvet skirt' },
    { sector, term: 'canvas tote' },
  ])
  const calls: string[] = []
  await runSocial(
    queries.slice(0, 1),
    'fake',
    new Set(),
    noop,
    async () => true,
    async (network, term) => {
      calls.push(network + ' ' + term)
      return { state: 'ok', items: [] }
    },
  )
  assert.deepEqual(calls, [
    'TikTok puffer jacket try on',
    'Reddit puffer jacket',
    'YouTube puffer jacket try on',
  ])
})

test('El filtro conserva artículos distintos del mismo medio y prioriza intención de compra sobre publicidad viral', () => {
  const source: Candidate = { ...signals[0], source: 'TikTok', channel: 'Monid', query: 'puffer jacket' }
  const promos = Array.from({ length: 5 }, (_, i) => ({
    ...source,
    id: 'ad' + i,
    title: 'Puffer jacket review #ad',
    views: 10000000,
  }))
  const buyer = { ...source, id: 'buyer', title: 'Where can I buy this puffer jacket?' }
  const other = { ...source, id: 'other', query: 'linen pants', title: 'Linen pants' }
  const ranked = selectPool([...promos, buyer, other])
  assert.equal(ranked[0].id, 'buyer')
  assert.ok(ranked.includes(other))
  assert.equal(ranked.length, 5)
})

test('Se validan diez productos con citas verificables y sin publicar el texto de contexto', () => {
  const output = validateIdeas({ ideas: proposals }, signals)
  assert.equal(new Set(output.map((i) => i.sector)).size, 10)
  assert.equal(new Set(output.map((i) => i.id)).size, 10)
  for (const idea of output) {
    assert.equal(idea.evidence[0]!.url, signals[items.indexOf(idea.en)]!.url)
    assert.ok(!('description' in idea.evidence[0]!))
  }
})

test('Puede repetir sectores y ordena todos los candidatos por la señal de compra y el cruce de fuentes', () => {
  const sameSector = signals.map((s) => ({ ...s, sector: 'Hogar' }))
  const buyer: Candidate = {
    ...sameSector[10],
    source: 'Reddit',
    channel: 'Monid',
    region: 'US',
    query: 'camping blanket',
    title: 'Where can I buy a camping blanket?',
  }
  const demo: Candidate = {
    ...buyer,
    id: 'extra',
    channel: 'RSS',
    source: 'Medio de camping',
    title: 'Camping blanket review',
    url: 'https://example.org/extra',
  }
  const ideas = [
    ...proposals.map((o) => ({ ...o, sector: 'Hogar' })),
    {
      ...proposals[0],
      sector: 'Hogar',
      en: 'camping blanket',
      title: 'Manta de camping plegable',
      sourcing: 'US camping blanket dropshipping',
      citations: [buyer.id, demo.id],
    },
  ]
  const output = validateIdeas({ ideas }, [...sameSector.slice(0, 10), buyer, demo])
  assert.equal(output.length, 10)
  assert.equal(new Set(output.map((o) => o.sector)).size, 1)
  assert.equal(output[0].en, 'camping blanket')
  assert.ok(output[0].evidence.every((s) => !('query' in s)))
})

test('No completa la lista con servicios, productos de relleno, costos inventados ni metas de vanidad', () => {
  const invalid = [
    { kind: 'Servicio' },
    { kind: 'Software' },
    { title: 'Planificador de cocina' },
    { title: 'Auditoría de compras' },
    { title: 'Ficha de conservación' },
    { title: 'Checklist de recetas' },
    { sourcing: 'US wholesale contrast belts' },
    { sourcing: 'silicone lids' },
    { pricing: 'El margen está garantizado.' },
    { pricing: 'Por tapa con 80% de margen.' },
    { rationale: 'Hubo 300 compras por video.' },
    { pilot: 'Medir si se consiguen 50 likes por video.' },
    { pilot: 'Medir si se agregan artículos al carrito.' },
  ]
  for (const patch of invalid) {
    const ideas = [{ ...proposals[0], ...patch }, ...proposals.slice(1)]
    assert.throws(() => validateIdeas({ ideas }, signals), /validar/, JSON.stringify(patch))
  }
  for (const title of ['Great silicone lids #ad', 'Guitar strap review']) {
    assert.throws(
      () => validateIdeas({ ideas: proposals }, [{ ...signals[0], title }, ...signals.slice(1)]),
      /validar/,
    )
  }
})

test('La validación rechaza citas inventadas, repetidas, de otro rubro o por encima del límite', () => {
  const extra = ['extra1', 'extra2'].map((id) => ({ ...signals[10]!, id, url: 'https://example.org/' + id }))
  const candidates = [...signals, ...extra]
  for (const citations of [
    [],
    ['inventada'],
    ['id0', 'inventada'],
    ['id0', 'id0'],
    ['id0', 'id1'],
    ['id10'],
    ['id0', 'id10', 'extra1', 'extra2'],
  ]) {
    const ideas = [{ ...proposals[0], citations }, ...proposals.slice(1)]
    assert.throws(() => validateIdeas({ ideas }, candidates), /validar/, JSON.stringify(citations))
  }
})

test('Los títulos equivalentes y campos inválidos no completan el cupo', () => {
  const invalid = [
    { title: proposals[1]!.title.toUpperCase() + '!' },
    { offer: 'https://example.org' },
    { hook: '<b>Buy</b>' },
    { price: 0 },
    { price: Infinity },
    { kind: 'Otro' },
    { risk: '' },
  ]
  for (const patch of invalid) {
    assert.throws(
      () => validateIdeas({ ideas: [{ ...proposals[0], ...patch }, ...proposals.slice(1)] }, signals),
      /validar/,
    )
  }
})

test('Con menos de diez señales la síntesis conserva el informe previo sin convocar al generador', async () => {
  const generate: Generator = async () => assert.fail('No corresponde generar')
  await assert.rejects(synthesize(signals.slice(0, 9), generate, []), /diez señales/)
})

test('La síntesis pide una sola corrección, transmite solo contexto breve y respeta las referencias', async () => {
  const prompts: string[] = []
  const generate: Generator = async (prompt, data) => {
    prompts.push(prompt)
    const payload = data as {
      market: string
      excludePreviousTitles: string[]
      signals: { id: string; context: string }[]
    }
    assert.equal(payload.market, 'US')
    assert.deepEqual(payload.excludePreviousTitles, ['Idea anterior'])
    assert.ok(payload.signals.every((s) => !('url' in s) && s.context.length <= 145))
    return {
      ideas: proposals
        .map((o, i) => ({ ...o, citations: [payload.signals[i].id] }))
        .filter((_, i) => (prompts.length === 1 ? i < 9 : i === 9)),
    }
  }
  const batch = await synthesize(signals, generate, ['Idea anterior'])
  assert.equal(batch.length, 10)
  assert.equal(batch.find((o) => o.en === items[0])?.evidence[0].id, signals[0].id)
  assert.equal(prompts.length, 2)
  assert.notEqual(prompts[0], prompts[1])
})

test('Dos resultados inválidos terminan la síntesis sin un tercer intento ni ideas de relleno', async () => {
  let attempts = 0
  const generate: Generator = async () => {
    attempts++
    return { ideas: [] }
  }
  await assert.rejects(synthesize(signals, generate, []), /validar/)
  assert.equal(attempts, 2)
})

test('Reddit con filtro mensual sin fecha exacta queda marcado, sin atribuirle fecha de publicación', () => {
  const record = { ...signals[0], source: 'Reddit', date: undefined }
  const [hit] = collect([record], 'Monid', new Set(), now)
  assert.equal(hit.date, '')
  assert.equal(hit.window, 'last-month')
  assert.equal(collect([record], 'Web', new Set(), now).length, 0)
  assert.equal(collect([{ ...record, source: 'TikTok' }], 'Monid', new Set(), now).length, 0)
})
