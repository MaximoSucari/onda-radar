import type { Terms } from './quote-analysis.ts'

// Parse only a supplier's current message. Keep ambiguous fields empty for review.
function clauses(body: string) {
  const lines: string[] = []
  const normalized = body
    .slice(0, 100000)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  for (const raw of normalized.split(/\r\n?|\n/)) {
    const line = raw.trim()
    if (
      /^(-+\s*(?:original message|mensaje original|forwarded message|mensaje reenviado)|(?:from|de|sent|enviado|begin forwarded message|inicio del mensaje reenviado):|(?:on|el)\s.+(?:wrote|escribio):|--$)/.test(
        line,
      )
    )
      break
    if (!line || line.startsWith('>')) continue
    for (const part of line.split(/[;|]|[,.]\s+/)) {
      if (part.length > 500) continue
      lines.push(
        part
          .trim()
          .replace(/^[-*•]\s+|\.$/g, '')
          .replace(/\s+/g, ' '),
      )
    }
  }
  return lines
}

const units = '(?:units?|pcs?|pieces?|unidades?|piezas?)'
const packs = '(?:packs?|packages?|paquetes?|cajas?|boxes|box|plans?|planes?)'
const count = '(?:\\d{1,3}(?:[.,]\\d{3})+|\\d+)'
const money = '(?:usd|us\\$|u\\$s|\\$|eur|€|gbp|£|cad|mxn|ars|aud)'
const value = `(?:${money} *)?\\d+(?:[.,]\\d{1,4})?(?: *${money})?`
const zero = '(?:waived|free|included|none|no charge|gratis|incluid[oa]|bonificad[oa]|sin cargo)'
const sep = '(?: *[:=] *| (?:is |of |de |es )?)'
const exact = (source: string) => new RegExp(`^(?:${source})$`)
const sizeLabel =
  '(?:pack size|units per pack|pieces per pack|piezas por paquete|unidades por paquete|tamano del paquete)'
const size = exact(`${sizeLabel}${sep}(${count})(?: ${units})?|(${count}) ${units} (?:per|por) ${packs}`)
const qtyLabel = '(?:(?:order |quoted |quote )?(?:quantity|qty)|cantidad(?: cotizada| del pedido)?)'
const minimumLabel = '(?:moq|minimum(?: order)?(?: quantity)?|(?:pedido |cantidad )?minim[oa](?: de compra)?)'
const qtyPattern = (label: string) =>
  exact(`${label}(?: \\(packs\\))?${sep}(${count})(?: (${packs}|${units}))?`)
const qty = qtyPattern(qtyLabel)
const moq = qtyPattern(minimumLabel)
const rateUnit = `(?:${packs}|${units}|each|ea|c/u)`
const rateLabel = `(?:unit price|precio unitario|(?:price|rate|precio)(?:(?: per | por |/)${rateUnit})?)`
const price = exact(`(?:(${rateLabel})${sep})?(${value})(?: *(?:per |por |/)?(${rateUnit}))?`)
const bundle = exact(
  `(?:${qtyLabel}${sep})?(${count}) (${packs}|${units})(?: (?:of|de) (${count})(?: ${units})?)? (?:at |@ ?|a )(.+)`,
)
function fee(label: string) {
  const field = `(?:(?:cargo de |costo de )?${label}(?: fee| cost| charge)?)`
  return exact(`${field}${sep}(${zero}|${value})|(?:free |no |sin cargo de )${field}`)
}
const prep = fee('(?:setup|set-up|set up|preparacion|configuracion|armado)')
const shipping = fee('(?:shipping|freight|delivery charge|envio|flete)')
const free = exact(zero)
const duration = '(?:business days?|working days?|dias? habiles?)'
const total =
  '(?:(?:total |door-to-door )?delivery(?: time)?|(?:plazo (?:total )?de )?entrega(?: total)?|activation(?: time)?|activacion)'
const delivery = exact(
  `${total}(?: in | en |${sep})(\\d+) ${duration}|${total} \\(${duration}\\)${sep}(\\d+)`,
)
const expiry =
  '(?:(?:quote |offer |price |prices )?(?:valid (?:until|through)|expires(?: on)?|expiration date)|(?:cotizacion )?(?:valida hasta|valido hasta|vigencia hasta|vence)(?: el)?)'
const validity = exact(`${expiry}(?: \\(yyyy-mm-dd\\))?${sep}(\\d{4}-\\d{2}-\\d{2})`)
const integer = (s: string) => Number(s.replace(/[.,]/g, ''))
const perPiece = exact(`(?:.*(?: |/))?(?:${units}|each|ea|c/u)|unit price|precio unitario`)
const unique = <T>(values: T[]) => (values.length && values.every((v) => v === values[0]) ? values[0] : null)

type QuotedNumber = { amount: number; unit: string }
export function parseTerms(body: string): Terms {
  const sizes: number[] = [],
    minimum: QuotedNumber[] = [],
    quantity: QuotedNumber[] = [],
    rates: QuotedNumber[] = []
  const fees: number[] = [],
    shippingFees: number[] = [],
    days: number[] = [],
    dates: string[] = []
  const currencies: Terms['currency'][] = []
  function amount(s: string) {
    if (/usd|us\$|u\$s/.test(s)) currencies.push('USD')
    if (/eur|€|gbp|£|cad|mxn|ars|aud/.test(s)) currencies.push('other')
    const n = s.match(/\d+(?:[.,]\d+)?/)?.[0]
    if (!n || /^[1-9]\d*[,.]\d{3}$/.test(n)) return NaN
    return Number(n.replace(',', '.'))
  }
  for (let part of clauses(body)) {
    if (/^(?:currency|moneda)[:=] ?(?:usd|eur|gbp|cad|mxn|ars|aud)$/.test(part))
      currencies.push(part.endsWith('usd') ? 'USD' : 'other')
    const combined = part.match(bundle)
    if (combined) {
      quantity.push({ amount: integer(combined[1]), unit: combined[2] })
      if (combined[3]) sizes.push(integer(combined[3]))
      part = combined[4]
    }
    const pack = part.match(size)
    if (pack) sizes.push(integer(pack[1] ?? pack[2]))
    for (const [pattern, list] of [
      [moq, minimum],
      [qty, quantity],
    ] as const) {
      const m = part.match(pattern)
      if (m) list.push({ amount: integer(m[1]), unit: m[2] ?? '' })
    }
    const p = part.match(price)
    if (p && (p[1] || (p[3] && /[^\d,.]/.test(p[2]))))
      rates.push({ amount: amount(p[2]), unit: p[3] ?? p[1] })
    for (const [pattern, list] of [
      [prep, fees],
      [shipping, shippingFees],
    ] as const) {
      const m = part.match(pattern)
      if (m) list.push(!m[1] || free.test(m[1]) ? 0 : amount(m[1]))
    }
    const time = part.match(delivery)
    if (time) days.push(Number(time[1] ?? time[2]))
    const date = part.match(validity)
    if (date) dates.push(date[1])
  }
  const positive = (v: number | null) => (v !== null && Number.isSafeInteger(v) && v > 0 ? v : null)
  const pack = positive(unique(sizes))
  // Convert only explicit per-piece figures. A partial pack or missing pack size needs review.
  const packsOf = (values: QuotedNumber[]) =>
    positive(unique(values.map((x) => (perPiece.test(x.unit) ? x.amount / (pack ?? NaN) : x.amount))))
  const rate = unique(
    rates.map((x) => (perPiece.test(x.unit) ? Number((x.amount * (pack ?? NaN)).toFixed(4)) : x.amount)),
  )
  const valid = unique(dates)
  const nonnegative = (v: number | null) => (v !== null && Number.isFinite(v) && v >= 0 ? v : null)
  return {
    currency: unique(currencies),
    rate: rate !== null && Number.isFinite(rate) && rate > 0 ? rate : null,
    pack,
    minimum: packsOf(minimum),
    quantity: packsOf(quantity),
    setup: nonnegative(unique(fees)),
    freight: nonnegative(unique(shippingFees)),
    deliveryDays: Number.isSafeInteger(unique(days)) ? unique(days) : null,
    validUntil:
      valid && Number.isFinite(Date.parse(valid)) && new Date(valid).toISOString().startsWith(valid)
        ? valid
        : null,
    scope: 'unknown',
    note: '',
  }
}
