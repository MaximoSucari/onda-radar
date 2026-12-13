import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseTerms } from '../src/parse-terms.ts'
import type { Terms } from '../src/quote-analysis.ts'

const empty: Terms = {
  currency: null,
  rate: null,
  pack: null,
  quantity: null,
  minimum: null,
  setup: null,
  freight: null,
  deliveryDays: null,
  validUntil: null,
  scope: 'unknown',
  note: '',
}
const quote = `Quantity: 100 packs
Pack size: 1 unit
Price per pack: USD 1.45
MOQ: 50 packs
Setup: waived
Freight: USD 18
Total delivery: 10 business days
Valid until: 2027-12-31`

test('Importa una respuesta en inglés y siempre deja pendiente confirmar alcance', () => {
  assert.deepEqual(parseTerms(quote + '\nScope: same'), {
    currency: 'USD',
    rate: 1.45,
    pack: 1,
    quantity: 100,
    minimum: 50,
    setup: 0,
    freight: 18,
    deliveryDays: 10,
    validUntil: '2027-12-31',
    scope: 'unknown',
    note: '',
  })
})
test('Reconoce títulos de campos con unidades explícitas', () => {
  assert.deepEqual(
    parseTerms(
      'Quantity (packs): 100; MOQ (packs): 40; Total delivery (business days): 7; Valid until (YYYY-MM-DD): 2027-01-31',
    ),
    { ...empty, quantity: 100, minimum: 40, deliveryDays: 7, validUntil: '2027-01-31' },
  )
})
test('Normaliza cantidades y tarifas por unidad únicamente si se conoce el tamaño de paquete', () => {
  const text =
    'Cantidad: 500 unidades; Precio unitario: USD 1,45; Mínimo: 100 unidades; Flete incluido; Preparación: USD 10; 5 piezas por paquete; Entrega total: 5 días hábiles; Válido hasta el 2027-02-28'
  assert.deepEqual(parseTerms(text), {
    currency: 'USD',
    rate: 7.25,
    pack: 5,
    quantity: 100,
    minimum: 20,
    setup: 10,
    freight: 0,
    deliveryDays: 5,
    validUntil: '2027-02-28',
    scope: 'unknown',
    note: '',
  })
  assert.deepEqual(parseTerms('USD 1.25 each, quantity: 50 units, minimum: 40 units'), {
    ...empty,
    currency: 'USD',
  })
  assert.equal(parseTerms('Pack size: 8, Quantity: 90 pieces').quantity, null)
})
test('Distingue precios, cantidad de packs y piezas en una línea compacta', () => {
  assert.deepEqual(
    parseTerms('1,000 packs of 5 units at USD 2.25 per pack, MOQ 50 packs, free shipping, setup USD 8'),
    { ...empty, currency: 'USD', rate: 2.25, pack: 5, quantity: 1000, minimum: 50, freight: 0, setup: 8 },
  )
  assert.deepEqual(parseTerms('100 packs'), empty)
})
test('Distingue cargos explícitos en cero, campos omitidos, fechas inválidas y plazos de producción', () => {
  const reply =
    'Total USD 234; MOQ: USD 150; Production: 8 business days; Shipping: 3 business days; Delivery: 3-9 business days; Free shipping on orders over USD 350; Valid until: 2027-02-29'
  assert.deepEqual(parseTerms(reply), empty)
  assert.deepEqual(parseTerms('No setup fee. Freight: $0. Delivery: 1 business day.'), {
    ...empty,
    setup: 0,
    freight: 0,
    deliveryDays: 1,
  })
  assert.deepEqual(
    parseTerms('Entrega en 7 días. Producción en 10 días hábiles. Tránsito: 4 días hábiles.'),
    empty,
  )
  assert.deepEqual(parseTerms('Setup: USD 1,000. Freight: USD 25 to USD 30'), { ...empty, currency: 'USD' })
})
test('No toma contenido citado en inglés, español o formato Outlook', () => {
  for (const prefix of [
    'On 2026-12-01, Vendor wrote:',
    'El martes 1 de diciembre escribió:',
    '-----Original Message-----',
    '--- Mensaje original ---',
    'From: Supplier',
    'De: Ventas',
  ]) {
    assert.deepEqual(parseTerms('Setup: waived\r\n' + prefix + '\r\n' + quote), { ...empty, setup: 0 })
  }
  assert.deepEqual(
    parseTerms(
      quote
        .split('\n')
        .map((s) => '> ' + s)
        .join('\n'),
    ),
    empty,
  )
})
test('No inventa USD a partir del signo $ ni adjudica un precio si compiten varias ofertas', () => {
  assert.deepEqual(parseTerms('Price per pack: $1.45'), { ...empty, rate: 1.45 })
  assert.deepEqual(parseTerms('Price per pack: CAD 1.45'), { ...empty, currency: 'other', rate: 1.45 })
  assert.deepEqual(
    parseTerms('Price per pack: USD 1.25; Price per pack: EUR 1.10; Freight: 3; Freight: 7'),
    empty,
  )
  assert.deepEqual(parseTerms('100 packs at USD 1.25 per pack; 200 packs at USD 1.10 per pack'), {
    ...empty,
    currency: 'USD',
  })
})
