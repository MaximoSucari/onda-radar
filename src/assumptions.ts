import type { Model, Project } from './engine.ts'
import type { Opportunity } from './research.ts'

export const scenarios = ['Conservador', 'Base', 'Optimista'] as const
export type Scenario = (typeof scenarios)[number]
type Kind = Opportunity['kind']
const adjustable = [
  'cost',
  'shipping',
  'extras',
  'cac',
  'fixed',
  'overhead',
  'capacity',
  'leadDays',
  'safety',
  'lot',
] as const
type Key = (typeof adjustable)[number]
type Values = Partial<Record<Key, number>>
type Choices = {
  scenario: Scenario | null
  // Preserve explicit zeroes and an intentional one-unit lot across changes of scenario.
  entered: Key[]
}
type Stored = Model & { assumptions?: Choices }
export type Preview = { scenario: Scenario | null; values: Values; model: Model }

// Illustrative inputs for a pilot. These ratios are editable hypotheses, never supplier quotes.
const profiles = {
  Conservador: {
    cost: { Producto: 0.42, Servicio: 0.56, Software: 0.24 },
    acquisition: 0.26,
    delivery: 6,
    days: 21,
    buffer: 7,
    lot: 6,
    services: 4,
    clients: 12,
  },
  Base: {
    cost: { Producto: 0.32, Servicio: 0.42, Software: 0.13 },
    acquisition: 0.18,
    delivery: 4.5,
    days: 14,
    buffer: 4,
    lot: 12,
    services: 8,
    clients: 25,
  },
  Optimista: {
    cost: { Producto: 0.24, Servicio: 0.3, Software: 0.07 },
    acquisition: 0.12,
    delivery: 3.5,
    days: 7,
    buffer: 2,
    lot: 24,
    services: 12,
    clients: 40,
  },
}
const cents = (value: number) => Math.round(value * 100) / 100
export function priceOptions(price: number) {
  return [...new Set([0.8, 1, 1.2].map((factor) => Math.max(0.01, cents(price * factor))))]
}

function proposed(kind: Kind, model: Model, scenario: Scenario): Values {
  const profile = profiles[scenario]
  return {
    cost: cents(model.price * profile.cost[kind]),
    extras: cents(0.3 + model.price * 0.03),
    cac: cents(model.price * profile.acquisition),
    fixed: 200,
    overhead: kind === 'Software' ? 49 : 29,
    ...(kind === 'Producto'
      ? {
          shipping: profile.delivery,
          leadDays: profile.days,
          ...(model.mode === 'stock' ? { lot: profile.lot, safety: profile.buffer } : {}),
        }
      : { capacity: kind === 'Software' ? profile.clients : profile.services }),
  }
}

function initial(model: Stored): Scenario | null {
  if (model.assumptions) return model.assumptions.scenario
  // Existing projects with entered data open in their original state.
  return model.incomplete &&
    !model.validated &&
    !model.stock &&
    !model.incoming &&
    !model.sales.some(Boolean) &&
    adjustable.every((key) => (key === 'lot' ? model.lot === 1 : !model[key]))
    ? 'Base'
    : null
}

// Only preferences and user edits are persisted. Suggestions never enter the underlying model.
export function editAssumptions(
  current: Stored,
  scenario: Scenario | null,
  patch: Partial<Model> = {},
): Model {
  const entered = new Set(current.assumptions?.entered ?? [])
  for (const key of adjustable) {
    if (key in patch) entered.add(key)
  }
  const result: Stored = { ...current, ...patch, assumptions: { scenario, entered: [...entered] } }
  return result
}

export function preview(project: Project, production?: number): Preview {
  const { market, idea, supply } = project
  const model: Stored = project.model
  const own = { model, scenario: null, values: {} }
  if (!idea.business || market !== 'us') return own
  const scenario = initial(model)
  if (!scenario) return own
  const values = proposed(idea.business.kind, model, scenario)
  if (production !== undefined && Number.isFinite(production) && production > 0) values.fixed = production
  for (const key of Object.keys(values) as Key[]) {
    const supplied = key === 'lot' ? model.lot !== 1 : Boolean(model[key])
    const verified =
      model.validated && ['cost', 'capacity', 'lot', 'leadDays', 'safety', 'shipping'].includes(key)
    if (
      supplied ||
      verified ||
      model.assumptions?.entered.includes(key) ||
      (key === 'cost' && supply.cost != null)
    )
      delete values[key]
  }
  return { scenario, values, model: { ...model, ...values } }
}
