export type StoreProduct = { title: string; description: string; price: number; sku: string }

// Shopify treats an omitted status as active. Set both visibility fields explicitly,
// and omit inventory, locations and fulfillment services to avoid stock adjustments.
export function shopDraftCSV(product: StoreProduct) {
  const { title, description, price, sku } = product
  if (!Number.isFinite(price) || price < 0.01 || price > 999999.99 || Number(price.toFixed(2)) !== price)
    throw Error('Usá un precio entre USD 0,01 y USD 999.999,99, con hasta dos decimales.')
  if (title.length > 255 || description.length > 5000 || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(sku))
    throw Error('Revisá la longitud del título y la descripción y usá un SKU válido.')
  const handle = sku
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  const columns = [
    'Title',
    'URL handle',
    'Description',
    'Published on online store',
    'Status',
    'SKU',
    'Option1 name',
    'Option1 value',
    'Price',
  ]
  const row = [
    title,
    handle.startsWith('onda-') ? handle : 'onda-' + handle,
    description.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
    'false',
    'draft',
    sku,
    'Title',
    'Default Title',
    price.toFixed(2),
  ]
  const cell = (value: string) => {
    const text = value.replace(/[\r\n\t]+/g, ' ').trim()
    if (!text || /^[=+@-]|[\p{Cc}\p{Cf}]/u.test(text))
      throw Error(
        'Revisá los campos del producto antes de exportar. Usá texto simple y evitá iniciar con signos de fórmula.',
      )
    return '"' + text.replaceAll('"', '""') + '"'
  }
  return columns.join(',') + '\r\n' + row.map(cell).join(',') + '\r\n'
}
