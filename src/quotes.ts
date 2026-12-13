import { assess, negotiate, type Terms } from './quote-analysis.ts'
import { estimate, type Vendor, type Inputs } from './supply.ts'
import type { Opportunity } from './research.ts'

export type Contact = {
  suggested?: boolean
  vendor: string
  domain: string
  email: string
  source: string
  checked: string
}
export type Envelope = { from: string; to: string; subject: string; body: string }
export type Letter = Envelope & {
  id: string
  thread: string
  vendor: Vendor
  method: 'smtp' | 'gmail'
  created: string
  status: 'draft' | 'sending' | 'uncertain' | 'sent' | 'handoff' | 'cancelled'
  replyId?: string
  started?: string
  messageId: string
}
export type Answer = {
  id: string
  thread: string
  vendor: Vendor
  from: string
  source: 'imap' | 'manual'
  date: string
  body: string
  subject: string
  messageId?: string
  terms?: Terms
}
export type Book = { revision: number; letters: Letter[]; answers: Answer[]; contacts: Contact[] }
export type Review = { token: string; expires: number; letter: Letter }
export type ResponseData = Book & {
  mail: { sender: string; canSend: boolean; canRead: boolean; temporary?: boolean }
  review?: Review
  notice?: string
}
export const supplierKey = (v: Vendor) =>
  new URL(v.url).hostname.replace(/^www\./, '') + '|' + v.vendor.toLowerCase().replace(/\W/g, '')
export const hostOf = (url: string) => new URL(url).hostname.replace(/^www\./, '')
export const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date())
export const singleAddress = (s: unknown): s is string =>
  typeof s === 'string' &&
  s.length <= 254 &&
  !s.includes('..') &&
  !s.startsWith('.') &&
  !s.includes('.@') &&
  /^[a-zA-Z0-9_.+-]{1,64}@(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/.test(s)
export function proposal(o: Opportunity, v: Vendor, a: Inputs, reply?: Answer) {
  const goods = o.kind === 'Producto'
  const n =
    estimate(v, a)?.packages ??
    Math.max(v.minimum ?? 1, goods ? Math.ceil((a.sales * v.perSale) / v.pack) : 1)
  const item =
    o.sourcing
      .replace(/\b(US|USA|suppliers?|wholesale|manufacturers?)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim() || o.en
  const label =
    (
      {
        '8bad003c3674':
          'custom magnetic dry erase boards, 8.5 x 11 inches, full color, with a marker and magnets',
        '18d335342e8e': 'custom printed pocket-size plastic measuring cards with a precise ruler scale',
        '4f04c2f95483': 'stackable craft organizers with a lid and movable dividers',
        '72a10eb16346': 'waterproof laser-printable blank nursery plant tags',
      } as Record<string, string>
    )[o.id] || item
  const qty = goods
    ? v.pack === 1
      ? n + ' unit' + (n === 1 ? '' : 's')
      : n + ' pack' + (n === 1 ? '' : 's') + ' of ' + v.pack + ' (' + n * v.pack + ' pieces total)'
    : v.basis === 'monthly'
      ? 'one monthly plan for a single operator'
      : 'one unit'
  const requirements = goods
    ? 'Please confirm the exact specifications, included accessories, sample availability and any artwork requirements.'
    : v.basis === 'monthly'
      ? 'Please confirm the commercial usage limits, overage fees and activation time in business days. We are considering monthly billing only.'
      : 'Please confirm the model, included equipment and availability.'
  const parts = reply?.terms
    ? ['Thank you for your quote regarding ' + label + '.', v.url, negotiate(v, reply.terms)]
    : [
        'Could you send an itemized quote for ' + qty + '? We are evaluating ' + label + ' for a US pilot.',
        'The product we are interested in is listed here.\n' + v.url,
        requirements,
        goods
          ? 'Please include the quantity, units per pack, price per pack in USD, minimum order, volume discounts, setup and any other fees. Specify zero for any waived charges.'
          : 'Please include the rate in USD, minimum commitment, setup costs and any other fees.',
        v.basis === 'monthly'
          ? 'Please include the first month total and quote expiration date.'
          : 'Please include freight to Miami, FL 33101, the total in USD, business days to delivery including transit, and the quote expiration date.',
        'This is a request for pricing only. Please do not start work, reserve inventory or place an order.',
      ]
  return {
    subject: (reply ? 'Revised quote' : 'Quote request') + ' | ' + o.en,
    body: ['Hello ' + v.vendor.replace(/\.$/, '') + ' team,', ...parts, 'Thank you.'].join('\n\n'),
  }
}
export function ranking(answers: Answer[], a: Inputs, day = today()) {
  const latest = new Map<string, Answer>()
  for (const answer of answers) {
    const key = supplierKey(answer.vendor)
    if (!latest.has(key) || latest.get(key)!.date <= answer.date) latest.set(key, answer)
  }
  return [...latest.values()]
    .map((answer) => ({
      answer,
      ...(answer.terms
        ? assess(answer.vendor, a, answer.terms, day)
        : { issues: ['Revisar la respuesta'], result: null, vendor: null }),
    }))
    .sort((x, y) =>
      x.result && y.result
        ? y.result.cash - x.result.cash ||
          x.answer.terms!.deliveryDays! - y.answer.terms!.deliveryDays! ||
          y.result.profit - x.result.profit
        : Number(!!y.result) - Number(!!x.result),
    )
}
export function gmailCompose(letter: Letter) {
  return (
    'https://mail.google.com/mail/?' +
    new URLSearchParams({
      authuser: letter.from,
      view: 'cm',
      fs: '1',
      to: letter.to,
      su: letter.subject,
      body: letter.body,
    })
  )
}
