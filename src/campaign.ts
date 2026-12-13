import { hosted } from './hosted.ts'
import { suggestBrief, type Angle, type Brief } from './brief.ts'
import type { Opportunity } from './research.ts'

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
