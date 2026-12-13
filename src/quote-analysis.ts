import { estimate, type Estimate, type Inputs, type Vendor } from './supply.ts'

export type Terms = {
  currency: 'USD' | 'other' | null
  rate: number | null
  pack: number | null
  minimum: number | null
  quantity: number | null
  setup: number | null
  freight: number | null
  deliveryDays: number | null
  validUntil: string | null
  scope: 'same' | 'different' | 'unknown'
  note: string
}

type Assessment = { issues: string[]; result: Estimate | null; vendor: Vendor | null }
const count = (n: number | null): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0
const amount = (n: number | null): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0 && n * 100 <= Number.MAX_SAFE_INTEGER
const price = (n: number | null): n is number => amount(n) && n > 0
const days = (n: number | null): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
const stocked = (v: Vendor) => v.basis === 'component' || v.basis === 'finished'
const day = (s: string | null): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const date = new Date(s + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === s
}

export function assess(v: Vendor, a: Inputs, t: Terms, today: string): Assessment {
  const issues: string[] = []
  const pending = (): Assessment => ({ issues, result: null, vendor: null })
  const { pack, minimum, quantity, rate, setup, freight, deliveryDays, validUntil } = t
  if (t.scope !== 'same') issues.push(t.scope === 'different' ? 'Alcance diferente' : 'Confirmar alcance')
  if (t.currency !== 'USD') issues.push('Confirmar importes en USD')
  if (!price(rate)) issues.push('Confirmar precio por paquete')
  if (!count(pack) || (!stocked(v) && pack !== 1)) issues.push('Revisar unidades por paquete')
  if (!count(minimum)) issues.push('Confirmar mínimo de compra')
  if (!count(quantity)) issues.push('Confirmar cantidad cotizada')
  if (!amount(setup)) issues.push('Confirmar cargo de preparación')
  if (!amount(freight)) issues.push('Confirmar flete de entrada')
  if (!days(deliveryDays)) issues.push('Confirmar plazo total en días hábiles')
  if (!day(today) || !day(validUntil)) issues.push('Confirmar fecha de vigencia')
  else if (validUntil < today) issues.push('Cotización vencida')
  if (count(quantity) && count(minimum) && quantity < minimum) issues.push('Cantidad inferior al mínimo')
  if (count(pack) && count(quantity)) {
    const units = pack * quantity
    if (!Number.isSafeInteger(units)) issues.push('Revisar tamaño del pedido')
    if (stocked(v) && units < a.sales * v.perSale) issues.push('El lote no cubre las ventas previstas')
  }
  if (issues.length || pack === null || rate === null || quantity === null) return pending()

  // The supplier priced a single order. Replace every catalog tier and never
  // let the calculator silently buy more packs to satisfy another threshold.
  const stage = v.basis === 'monthly' ? 'access' : 'delivery'
  const vendor: Vendor = {
    ...v,
    pack,
    minimum,
    tiers: [{ from: quantity, price: rate }],
    setup,
    freight,
    stage,
    daysMin: deliveryDays,
    daysMax: deliveryDays,
    lead:
      (stage === 'access' ? 'Activación' : 'Entrega') +
      (deliveryDays === 0
        ? ' en el día'
        : ' en ' + deliveryDays + (deliveryDays === 1 ? ' día hábil' : ' días hábiles')),
    note:
      'Cotización por ' +
      quantity +
      (quantity === 1 ? ' paquete' : ' paquetes') +
      ' vigente hasta ' +
      validUntil +
      '. ' +
      t.note,
  }
  const result = estimate(vendor, a)
  if (!result || !price(result.subtotal) || !amount(result.outlay) || !Number.isFinite(result.margin)) {
    issues.push('Revisar importes y volumen del escenario')
  } else if (result.packages !== quantity) {
    issues.push('El mínimo monetario requiere otra cantidad. Pedí una nueva cotización.')
  } else return { issues, vendor, result }
  return pending()
}

// Never copy a supplier's free text or links into an outbound draft.
export function negotiate(v: Vendor, t: Terms): string {
  const goods = stocked(v)
  const unit = goods ? 'pack' : v.basis === 'monthly' ? 'monthly plan' : 'unit'
  const volume = count(t.quantity)
    ? t.quantity + ' ' + unit + (t.quantity === 1 ? '' : 's')
    : 'the requested quantity'
  const requests: string[] = []
  if (t.scope !== 'same') requests.push('confirm the original specifications and what is included')
  if (!count(t.pack) || (!goods && t.pack !== 1)) requests.push('specify how many units are included')
  if (!count(t.minimum)) requests.push('state the minimum order')
  if (!count(t.quantity) || (count(t.minimum) && t.quantity < t.minimum))
    requests.push('confirm the exact quantity you can quote')
  if (!price(t.rate) || t.currency !== 'USD') requests.push('quote the price per ' + unit + ' in USD')
  if (!amount(t.setup)) requests.push('itemize the setup fee, including zero if waived')
  if (!amount(t.freight)) requests.push('itemize shipping, including zero if included')
  if (!days(t.deliveryDays))
    requests.push(
      v.basis === 'monthly'
        ? 'confirm activation time in business days'
        : 'confirm total business days to delivery, including transit',
    )

  if (t.currency === 'USD' && price(t.rate) && count(t.quantity) && t.rate * t.quantity < (v.minimumUsd ?? 0))
    requests.push('clarify whether your usual minimum spend applies to this quote')
  const clarification = requests.length
    ? 'Could you clarify the following points?\n' +
      requests.map((text) => '- Please ' + text + '.').join('\n')
    : ''
  const improved = requests.length === 0
  const ask = improved
    ? price(t.setup)
      ? 'Could you waive the USD ' + t.setup + ' setup fee for ' + volume + '?'
      : price(t.freight)
        ? 'Could you include shipping at no additional cost for ' + volume + '?'
        : 'Could you reduce the quoted rate of USD ' + t.rate + ' per ' + unit + ' by 5% for ' + volume + '?'
    : 'What is the best price you can offer for the original requirements?'
  return [
    clarification,
    ask,
    'Please send a revised itemized total in USD and the date through which it is valid. This is a pricing inquiry only. Please do not reserve stock or start work.',
  ]
    .filter(Boolean)
    .join('\n\n')
}
