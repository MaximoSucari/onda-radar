import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shopDraftCSV } from '../src/shop-export-csv.ts'

const product = {
  title: 'The Handoff Board',
  description: 'A dry erase board for families.',
  sku: 'RELAY_01',
  price: 24,
}
test('Exporta un único producto en borrador sin activar inventario ni publicación', () => {
  const [headers, row, tail] = shopDraftCSV(product).split('\r\n')
  assert.equal(
    headers,
    'Title,URL handle,Description,Published on online store,Status,SKU,Option1 name,Option1 value,Price',
  )
  assert.equal(
    row,
    '"The Handoff Board","onda-relay-01","A dry erase board for families.","false","draft","RELAY_01","Title","Default Title","24.00"',
  )
  assert.equal(tail, '')
  assert.match(shopDraftCSV({ ...product, sku: 'ONDA-8BAD003C3674' }), /,"onda-8bad003c3674",/)
})
test('Escapa textos, comillas y caracteres HTML y mantiene el precio con punto decimal', () => {
  const csv = shopDraftCSV({
    ...product,
    title: 'Tray, "Large"',
    description: 'Keep & sort\r\n<tools>',
    price: 23.45,
  })
  assert.ok(csv.includes('"Tray, ""Large"""'))
  assert.ok(csv.includes('"Keep &amp; sort &lt;tools&gt;"'))
  assert.ok(csv.endsWith('"23.45"\r\n'))
})
test('No genera CSV con fórmulas de planilla, campos vacíos o precios inválidos', () => {
  for (const patch of [
    { sku: '-9' },
    { title: '\t=NOW()' },
    { description: '@test' },
    { sku: '   ' },
    { price: NaN },
    { price: 0 },
    { price: 0.005 },
  ]) {
    assert.throws(() => shopDraftCSV({ ...product, ...patch }))
  }
})
