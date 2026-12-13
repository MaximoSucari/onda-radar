import { hosted } from './hosted.ts'
import { suggestBrief, type Angle, type Brief } from './brief.ts'
import type { Opportunity } from './research.ts'

// Keep these small, trusted illustrations in the versioned client bundle.
// A deployment changing the public directory must not break a still-open tab.
const vectors = import.meta.env?.MODE
  ? import.meta.glob<string>('../public/concepts/*.svg', { query: '?raw', import: 'default', eager: true })
  : {}
const vectorUrls = new Map<string, string>()
export function conceptUrl(slug: string, detail = false): string {
  const key = slug + (detail ? ':detail' : '')
  const hit = vectorUrls.get(key)
  if (hit) return hit
  const source = vectors['../public/concepts/' + slug + '.svg']
  if (!source) return '/concepts/' + encodeURIComponent(slug) + '.svg'
  // Match the center two-thirds crop made by hostedImages.
  const frame = detail
    ? source.replace('viewBox="0 0 640 640"', 'viewBox="106.667 106.667 426.666 426.666"')
    : source
  const url =
    'data:image/svg+xml,' +
    encodeURIComponent(frame).replace(/['()]/g, (c) => '%' + c.charCodeAt(0).toString(16))
  vectorUrls.set(key, url)
  return url
}

export const networks = { tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube' }
export type Network = keyof typeof networks
export const angles = { demo: 'Demostración', problem: 'Problema', compare: 'Comparación' }
export type Settings = {
  angle: Angle
  testChannel?: Network
  platforms: Network[]
  creators: number
  fee: number
  duration: 15 | 30 | 45
  days: 7 | 14 | 30
  startsAt: string
  edits: Partial<Record<Angle, Brief>>
}
export function day(from: Date, delta: number) {
  return new Date(from.getTime() + delta * 86400000).toISOString().slice(0, 10)
}
export function suggestions(now = new Date()): Settings {
  return {
    angle: 'demo',
    platforms: ['tiktok', 'instagram'],
    creators: 2,
    fee: 100,
    days: 7,
    duration: 30,
    startsAt: day(now, 1),
    edits: {},
  }
}
export function currentBrief(o: Opportunity, s: Settings) {
  return s.edits[s.angle] ?? suggestBrief(o, s.angle)
}
export function campaign(o: Opportunity, s: Settings) {
  const b = currentBrief(o, s)
  const { platforms, startsAt, days, duration } = s
  const end = day(new Date(startsAt), days - 1)
  const copy = [
    b.description,
    '**Audience**\n' + b.audience,
    '**Format**\nOne ' +
      duration +
      's vertical video (9:16) in US English. Provide original footage with captions, ready for ' +
      platforms.map((p) => networks[p]).join(' / ') +
      '.',
    '**Opening line**\n' + b.hook,
    '**Shot list**\n' + b.shots.map((v, i) => i + 1 + '. ' + v).join('\n'),
    '**Closing line**\n' + b.cta,
    '**Review**\nInternal concept only. No posting or distribution. Show the prototype clearly, use licensed audio and original visuals, and avoid unverified claims or personal data.',
  ].join('\n\n')
  return { name: 'Onda · ' + b.name, startsAt, endsAt: end, platforms, brief: copy, minPosts: 1 }
}
export function asMarkdown(o: Opportunity, s: Settings) {
  const data = campaign(o, s)
  return [
    '# ' + data.name,
    (hosted ? 'Propuesta local de Onda · ' : 'Borrador interno · Kora Creators · ') +
      data.startsAt +
      ' → ' +
      data.endsAt,
    'Simulación local de producción · ' +
      s.creators +
      ' × USD ' +
      s.fee +
      ' = USD ' +
      s.creators * s.fee +
      '. Sin pagos ni contrataciones.',
    data.brief,
    '',
  ].join('\n\n')
}
export const photoIndex = [
  'Shift Sales Reconciliation',
  'Family Handoff Board',
  'Screw Identification Card',
  'Project Pause Trays',
  'Shared Finish Run Planner',
  'Packed Jacket Measurements',
  'Beverage Shelf Counter',
  'Rebloom Care Tags',
  'Promotion Summary Audit',
  'Open Jar Dinner Planner',
]

// Coordinates within the 3 × 3 concept sheet. Browser previews and the PNGs
// exported to stores use the same frames. Keep a small inset at every seam.
export const marketTile = 418
const marketPhotos: [name: string, detailX: number, detailY: number, width: number, backdrop: string][] = [
  ['Sunset Graphic Tee', 80, 45, 256, '#fae9d6'],
  ['Croissant Dad Hat', 161, 77, 210, '#fccab7'],
  ['Market Tomato Tote', 85, 133, 244, '#b0d9ef'],
  ['Cherry Stripe Pouch', 14, 62, 237, '#fee7af'],
  ['Coast Weekender', 70, 75, 272, '#f1ddc8'],
  ['Picnic Dog Bandana', 101, 72, 229, '#cfebcd'],
  ['Lilac Steel Tumbler', 93, 38, 230, '#fcd2c6'],
  ['Cherry Crewneck', 153, 36, 211, '#b3d5ec'],
  ['Pace Belt Bag', 59, 59, 277, '#def3bc'],
]
export function marketBackdrop(name: string) {
  return marketPhotos.find(([product]) => product === name)?.[4]
}
export function marketPhoto(name: string, detail = false) {
  const index = marketPhotos.findIndex(([product]) => product === name)
  if (index < 0) return
  const [, x, y, size] = marketPhotos[index]
  const width = detail ? size : marketTile - 8
  return {
    left: (index % 3) * marketTile + (detail ? x : 4),
    top: Math.floor(index / 3) * marketTile + (detail ? y : 4),
    width,
    height: width,
  }
}

export const campaignStorage = 'onda-campaign:v1:'
// A storefront experiment must never overwrite the idea's original creator brief.
export function campaignKey(id: string, variant?: string | null) {
  return variant && /^[a-f0-9-]{36}$/.test(variant) ? id + ':store:' + variant : id
}
export function loadPlan(id: string, variant?: string | null): Settings {
  const fallback = suggestions()
  try {
    const plan: Settings = JSON.parse(
      localStorage.getItem(campaignStorage + campaignKey(id, variant)) || 'null',
    )
    if (
      !plan ||
      !Object.hasOwn(angles, plan.angle) ||
      (plan.testChannel !== undefined && !Object.hasOwn(networks, plan.testChannel)) ||
      !plan.platforms?.length ||
      !plan.platforms.every((p) => Object.hasOwn(networks, p)) ||
      !Number.isFinite(Date.parse(plan.startsAt))
    )
      return fallback
    return plan.startsAt < day(new Date(), 0) ? { ...plan, startsAt: fallback.startsAt } : plan
  } catch {
    return fallback
  }
}
