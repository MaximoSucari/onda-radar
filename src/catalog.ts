import type { Opportunity } from './research.ts'

export const markets = {
  us: { city: 'Miami', name: 'Estados Unidos', flag: '🇺🇸', code: 'USD', zone: 'America/New_York' },
  ar: {
    city: 'Buenos Aires',
    name: 'Argentina',
    flag: '🇦🇷',
    code: 'ARS',
    zone: 'America/Argentina/Buenos_Aires',
  },
}
export type Market = keyof typeof markets
export type Item = { title: string; url: string; date?: string; tags?: string[] }
export type Feed = { name: string; url: string; state: 'ok' | 'error' | 'unconfigured'; items: Item[] }
export type Evidence = Item & { source: string; from?: 'rss' | 'manual' }
export type Price = {
  value: number
  max?: number
  available: boolean
  variant?: string
  count?: number
  when: string
}
export type Snapshot = {
  feeds: Feed[]
  prices: Record<string, Price>
  checked: string
  shopify: boolean
  sideShift: boolean
}
export type Lead = {
  name: string
  url: string
  note: string
  match: 'base' | 'similar' | 'quote'
  key?: string
  cost?: number
  minimum?: number
}
export type Idea = {
  id: string
  tile: number
  title: string
  en: string
  category: string
  business?: Opportunity
  origin: string
  flag: string
  region: string
  summary: string
  hook: string
  hookEN: string
  pattern: RegExp
  sources: Evidence[]
  us: Lead
  ar: Lead
  prices: [number, number]
  generated?: boolean
}
const runway = {
  source: 'Fashionista',
  date: '2026-06-04',
  url: 'https://fashionista.com/2026/06/miami-swim-week-trends-2026',
}
const br = {
  source: 'Pátio Hype',
  date: '2026-12-09',
  url: 'https://patiohype.com.br/tendencias-moda-praia-verao-2027/',
}
const mulher = {
  source: 'Mulher',
  date: '2026-12-02',
  url: 'https://www.mulher.com.br/moda-e-beleza/moda/moda-praia-verao-2027',
}
const esp = {
  source: 'El País',
  date: '2026-07-04',
  url: 'https://elpais.com/smoda/moda/2026-07-04/un-dia-en-el-mar-con-las-tendencias-decisivas-del-verano-2026.html',
}
const brazil = { origin: 'Brasil', region: 'BR', flag: '🇧🇷' }
const miami = { origin: 'Miami', region: 'US', flag: '🇺🇸' }
const spain = { origin: 'España', region: 'ES', flag: '🇪🇸' }
const pf = (id: number, cost: number, note: string, match: Lead['match'] = 'base'): Lead => ({
  name: 'Printful',
  url:
    id === 667
      ? 'https://www.printful.com/custom/womens/swimwear/all-over-print-recycled-string-bikini'
      : 'https://api.printful.com/products/' + id,
  note,
  key: String(id),
  cost,
  match,
})
export const praga = 'https://www.pragabikinismayoristas.com.ar/'
export const proverbio = 'https://www.proverbioweb.com.ar/trajes-de-bano/mujer/'
const prov = (slug: string, cost: number, note: string): Lead => ({
  name: 'Proverbio · Flores',
  url: 'https://www.proverbioweb.com.ar/productos/' + slug + '/',
  key: slug,
  match: 'base',
  cost,
  minimum: 90000,
  note:
    note +
    ' Precio de lista. Mínimo de $90.000 con tarjeta. Confirmar surtido, flete y descuento por transferencia.',
})
const supplier = (name: string, url: string, note: string): Lead => ({ name, url, note, match: 'quote' })
export const moda = supplier(
  'La Moda · Miami',
  'https://lamodaclothings.com/collections/wholesale-swimwear',
  'Mayorista B2B. Confirmar modelo, cuenta, mínimo de apertura y unidades por pack antes de presupuestar.',
)
export const marine = supplier(
  'Lencería Marina · Once',
  'https://lenceriamarina.com.ar/productos/off-mallasml316/',
  'ML316 con argolla. Confirmar cantidad por paquete, colores y precio final.',
)
const vm = supplier(
  'VM Bikinis',
  'https://www.vmbikinis.com.ar/mayorista/',
  'Mar del Plata. Consultar modelo y condiciones del mínimo de 50 conjuntos.',
)
const arSearch = (term: string) =>
  supplier(
    'Mercado Libre Argentina',
    'https://listado.mercadolibre.com.ar/' + term + '-por-mayor',
    'Búsqueda de mayoristas. Falta identificar vendedor, validar stock y pedir cotización.',
  )
const printed = pf(
  667,
  28.04,
  'Base de tiras personalizable bajo demanda. Hay que preparar la estampa y verificar una muestra. El costo varía por talle.',
)
const stripe = /\b(raya(?:da)?s?|listrad[ao]s?|stripes?|striped)\b/
const dots = /\b(lunares|polka dots?|poa)\b/
export const ideas: Idea[] = [
  {
    id: 'vichy',
    tile: 6,
    title: 'Bikini vichy',
    en: 'Gingham string bikini',
    category: 'Bikinis',
    origin: 'Milán',
    flag: '🇮🇹',
    region: 'IT',
    summary:
      'El cuadrillé volvió a la moda de baño. Probá dos colores en preventa y medí qué combinación de talle y estampa recibe más reservas.',
    hook: '¿Amarillo manteca o rojo? Un mismo cuadrillé para dos planes de playa.',
    hookEN: 'Butter yellow or cherry red? One gingham print, two beach looks.',
    pattern: /\b(vichy|gingham|cuadrille|xadrez)\b/,
    sources: [
      {
        source: 'Vogue España',
        date: '2026-05',
        title: 'Cuadros en bikinis y una referencia de estilo en Milán.',
        url: 'https://www.vogue.es/articulos/bikinis-y-banadores-todos-los-modelos-en-tendencia-de-primavera-verano-2026',
      },
      {
        source: 'El Español',
        date: '2026-07-17',
        title: 'Los cuadros vichy vuelven a aparecer en trajes de baño.',
        url: 'https://www.elespanol.com/mujer/moda/20260717/banadores-bikinis-llevan-verano-rebajas-tendencias-trucos-estilo-favorecen/1003744319062_3.amp.html',
      },
    ],
    us: printed,
    ar: {
      name: 'Praga Bikinis · Merlo',
      url: praga + 'productos/bikini-triana-cuadrille-amarillo-1aknl/',
      note: 'Triana amarillo con aro. Mínimo surtido de $100.000 antes de envío. Precio sin IVA. Confirmar talles y factura.',
      key: 'bikini-triana-cuadrille-amarillo-1aknl',
      cost: 17990,
      minimum: 100000,
      match: 'base',
    },
    prices: [64, 49000],
  },
  {
    id: 'argollas',
    tile: 0,
    title: 'Bikini con argollas',
    en: 'Ring detail bikini',
    category: 'Bikinis',
    ...miami,
    summary:
      'El herraje convierte una bikini lisa en una pieza reconocible. Probá una cápsula de dos tonos con un video que muestre el ajuste de cerca.',
    hook: 'El detalle dorado que cambia una bikini lisa.',
    hookEN: 'One gold detail that changes a simple bikini.',
    pattern: /\b(argollas?|arandelas?|argolas?|o.rings?|herrajes?)\b/,
    sources: [
      { ...runway, title: 'Varias marcas mostraron herrajes en Miami Swim Week.' },
      { ...br, title: 'La prensa brasileña destaca las argollas para la temporada 2027.' },
      {
        source: 'TN Estilo',
        date: '2026-12-09',
        title: 'Aparecen arandelas en looks de verano en Argentina.',
        url: 'https://tn.com.ar/estilo/2026/12/09/romina-malaspina-redoblo-la-apuesta-con-la-microbikini-mas-audaz-del-verano-cavada-con-frunces-y-arandelas/',
      },
    ],
    us: supplier(
      'La Moda · Miami',
      'https://lamodaclothings.com/collections/wholesale-swimwear/products/bikini-sets',
      'Modelo tropical con herrajes. Confirmar forma de argolla, colores, precio del pack y mínimo de apertura.',
    ),
    ar: prov(
      'bikini-top-con-argolla-en-el-frente-y-vedetina-art-171-11mi0',
      16500,
      'Art. 171 con argolla central.',
    ),
    prices: [69, 45000],
  },
  {
    id: 'tiro-alto',
    tile: 4,
    title: 'Bikini de tiro alto',
    en: 'High-waisted bikini',
    category: 'Bikinis',
    ...brazil,
    summary:
      'Probá un conjunto liso de tiro alto con guía de medidas en video. Medí reservas por talle antes de decidir el surtido.',
    hook: 'Cómo elegir el tiro de la bikini usando tu jean favorito.',
    hookEN: 'Find your bikini rise with your favorite jeans.',
    pattern: /tiro alto|cintura alta|high.waist/,
    sources: [
      { ...mulher, title: 'La cintura alta se mantiene en las colecciones de verano.' },
      { ...br, title: 'Siluetas de tiro alto en las propuestas brasileñas.' },
    ],
    us: pf(468, 36.36, 'Modelo de tiro alto personalizable. Confirmar color y calce de muestra.'),
    ar: prov('art-60002-b601q', 13750, 'Art. 60002 de tiro alto.'),
    prices: [79, 43000],
  },
  {
    id: 'cebra',
    tile: 8,
    title: 'Bikini animal print',
    en: 'Zebra print bikini',
    category: 'Bikinis',
    ...brazil,
    summary:
      'Una microcolección de rayas de cebra en blanco y negro. Compará el estampado con una opción lisa al mismo precio.',
    hook: 'El mismo bolso, dos looks. ¿Cebra o negro?',
    hookEN: 'Same bag, two looks. Zebra or solid black?',
    pattern: /animal print|\b(cebra|zebra|leopard[oa]?)\b/,
    sources: [
      { ...br, title: 'El motivo de cebra aparece en las propuestas de playa.' },
      { ...runway, title: 'Estampas animales en las pasarelas de Miami.' },
    ],
    us: printed,
    ar: {
      name: 'Ellui · Flores',
      url: 'https://www.ellui.com.ar/producto/bikini-reversible-ssbk5/',
      cost: 20000,
      minimum: 100000,
      match: 'base',
      note: 'SSBK5 reversible, cebra y liso. Confirmar combinación por talle y precio.',
    },
    prices: [64, 53000],
  },
  {
    id: 'panuelo',
    tile: 3,
    title: 'Pañuelo multiuso',
    en: 'Printed beach scarf',
    category: 'Accesorios',
    origin: 'Río de Janeiro',
    region: 'BR',
    flag: '🇧🇷',
    summary:
      'Un único accesorio para el pelo, el cuello o el bolso. Lanzalo como complemento de una bikini y medí si aumenta el valor del carrito.',
    hook: 'Tres formas de usar un pañuelo en quince segundos.',
    hookEN: 'Three ways to tie one scarf in fifteen seconds.',
    pattern: /\b(panuelos?|lencos?|bandanas?|headscar[fv])/,
    sources: [
      {
        source: 'Veja Rio',
        date: '2026-02',
        title: 'Pañuelos atados a la cabeza y al bolso en las playas de Río.',
        url: 'https://vejario.abril.com.br/beira-mar/menos-e-mais-estilo-praias-2026/',
      },
      { ...runway, title: 'Pañuelos como accesorio en Miami.' },
    ],
    us: pf(630, 10.35, 'Bandana estampable. Verificar dimensión para cada uso.'),
    ar: arSearch('panuelo-saten'),
    prices: [36, 22000],
  },
  {
    id: 'crochet',
    tile: 7,
    title: 'Salida de crochet',
    en: 'Crochet cover-up',
    category: 'Indumentaria',
    ...brazil,
    summary:
      'Una salida liviana para pasar de la playa a un almuerzo. Testeá largo y transparencia con una muestra antes de pedir un lote.',
    hook: 'Del agua a la mesa con una sola prenda.',
    hookEN: 'Beach to lunch with just one layer.',
    pattern: /\b(crochet?|ganchillo)\b/,
    sources: [
      {
        source: 'CLAUDIA',
        date: '2026-12-10',
        url: 'https://claudia.abril.com.br/moda/tendencias-moda-praia-verao-2027/',
        title: 'Tejidos artesanales entre las propuestas brasileñas.',
      },
      { ...br, title: 'Vuelve el tejido calado para playa.' },
    ],
    us: supplier(
      'La Moda · Miami',
      'https://lamodaclothings.com/products/caftan',
      'Caftán calado blanco en pack de cuatro. Confirmar precio por pack y mínimo total.',
    ),
    ar: arSearch('salida-de-playa-crochet'),
    prices: [89, 59000],
  },
  {
    id: 'entera',
    tile: 2,
    title: 'Enteriza asimétrica',
    en: 'Asymmetric one-piece',
    category: 'Indumentaria',
    origin: 'Río de Janeiro',
    flag: '🇧🇷',
    region: 'BR',
    summary:
      'Una enteriza que también se usa como body. Compará el mensaje de doble uso con un video centrado en el calce.',
    hook: 'Una enteriza, una camisa y dos planes en el día.',
    hookEN: 'One swimsuit, one shirt, two plans.',
    pattern: /asimetric|assimetric|asymmetric|cut.out/,
    sources: [
      { ...br, title: 'Recortes y siluetas de un hombro en Río.' },
      { ...mulher, title: 'Asimetrías entre las formas previstas para el verano.' },
    ],
    us: pf(
      272,
      25.96,
      'Referencia de enteriza clásica. El corte asimétrico requiere otro proveedor.',
      'similar',
    ),
    ar: vm,
    prices: [75, 59000],
  },
  {
    id: 'rafia',
    tile: 1,
    title: 'Bolso de rafia XL',
    en: 'Oversized raffia tote',
    category: 'Accesorios',
    ...spain,
    summary:
      'Un bolso para llevar todo el día de playa en un solo viaje. Mostrá su capacidad con una lista concreta de objetos.',
    hook: '¿Entra una toalla, un libro y la botella en el mismo bolso?',
    hookEN: 'Can a towel, a book and a water bottle fit together?',
    pattern: /rafia|raffia|bolsa de palha/,
    sources: [
      { ...esp, title: 'Capazos de gran tamaño de rafia trenzada.' },
      { ...runway, title: 'Bolsos tejidos de gran formato en Miami.' },
    ],
    us: pf(274, 23.88, 'Tote de tela, no es rafia. Cotizar la fibra tejida por separado.', 'similar'),
    ar: arSearch('bolso-rafia'),
    prices: [69, 51000],
  },
  {
    id: 'ala-ancha',
    tile: 5,
    title: 'Sombrero de ala ancha',
    en: 'Wide-brim beach hat',
    category: 'Accesorios',
    ...miami,
    summary:
      'Probá un sombrero de ala ancha con cinta intercambiable. Validá el costo de envío antes de ofrecer un precio cerrado.',
    hook: 'Dos cintas, un solo sombrero para todo el viaje.',
    hookEN: 'Two ribbons, one hat for the whole trip.',
    pattern: /ala ancha|wide.brim|chapeu de aba/,
    sources: [{ ...runway, title: 'Sombreros de ala extragrande en Miami Swim Week.' }],
    us: pf(654, 25.49, 'Piluso reversible de tela. Solo comparable, no cubre ala ancha ni paja.', 'similar'),
    ar: arSearch('sombrero-ala-ancha'),
    prices: [65, 43000],
  },
  {
    id: 'volados',
    tile: 9,
    title: 'Bikini con volados',
    en: 'Ruffled bikini',
    category: 'Bikinis',
    ...miami,
    summary:
      'Un top con volados para combinar con básicos. Compará reservas del top suelto contra el conjunto completo.',
    hook: 'Un cambio de textura para renovar la parte de arriba.',
    hookEN: 'A little texture to refresh your swim top.',
    pattern: /\b(volados?|volantes|babados?|ruffles?)\b/,
    sources: [{ ...runway, title: 'Los volados aparecen en los trajes de baño de pasarela.' }],
    us: moda,
    ar: vm,
    prices: [68, 47000],
  },
]

export const emerging = [
  {
    id: 'rayas',
    pattern: stripe,
    title: 'Bikini a rayas',
    en: 'Striped bikini',
    hook: '¿Rayas finas o anchas? Elegí la estampa del verano.',
    hookEN: 'Thin or wide? Pick your summer stripe.',
  },
  {
    id: 'lunares',
    pattern: dots,
    title: 'Bikini de lunares',
    en: 'Polka dot bikini',
    hook: 'Un clásico en dos escalas. ¿Qué lunar elegís?',
    hookEN: 'Two sizes, one classic print. Pick your dots.',
  },
]

export function spinOff(rule: (typeof emerging)[number], item: Evidence): Idea {
  const region = item.source.includes('TN')
    ? 'AR'
    : item.source.includes('Brasil') || item.source.includes('CLAUDIA')
      ? 'BR'
      : ''
  return {
    ...ideas[0],
    ...rule,
    tile: -1,
    origin: region === 'AR' ? 'Argentina' : region === 'BR' ? 'Brasil' : 'Sin ubicar',
    region,
    flag: region === 'AR' ? '🇦🇷' : region === 'BR' ? '🇧🇷' : '🌐',
    summary:
      'El radar detectó una estampa en una fuente reciente. Prepará dos escalas del motivo y probá reservas al mismo precio antes de fabricar.',
    generated: true,
    sources: [item],
    ar: vm,
  }
}
