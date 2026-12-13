export type Platform = 'TikTok' | 'Reddit' | 'YouTube'
export type Channel = 'Monid' | 'RSS' | 'Web'
export type Signal = {
  id: string
  channel: Channel
  source: string
  sector: string
  title: string
  date: string
  window?: 'last-month'
  url: string
  region?: string
  likes?: number
  comments?: number
  views?: number
}
export type Opportunity = {
  id: string
  title: string
  sector: string
  kind: 'Producto' | 'Servicio' | 'Software'
  customer: string
  problem: string
  offer: string
  rationale: string
  pricing: string
  price: number
  pilot: string
  risk: string
  en: string
  hook: string
  sourcing: string
  evidence: Signal[]
  comparison?: { name: string; url: string; date: string; note: string }
}
export type SourceReport = {
  channel: Channel
  name: string
  query?: string
  state: 'ok' | 'error' | 'limited' | 'auth' | 'unconfigured'
  count: number
  reason?: string
}
export type ResearchRun = {
  id: string
  createdAt: string
  sources: SourceReport[]
  signals: number
  candidates: number
  ideas: Opportunity[]
}
export type ResearchState = {
  current?: ResearchRun
  history: { id: string; createdAt: string }[]
  running: boolean
  stage: string
  error?: string
  configured: boolean
  remaining: number
  shopify: boolean
  sideShift: boolean
}
