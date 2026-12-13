import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { suggestBrief, type Angle, type Brief } from '../src/brief.ts'
import { catalog, toIdea } from '../src/markets.ts'
import { campaign, suggestions } from '../src/campaign.ts'
import type { Opportunity, ResearchRun } from '../src/research.ts'

const run: ResearchRun = JSON.parse(await readFile('data/ultimo-informe.json', 'utf8'))
const angles: Angle[] = ['demo', 'problem', 'compare']

function checkLengths(b: Brief) {
  const check = (s: string, limit: number) => {
    assert.ok(s.trim().length && s.length <= limit, s)
    assert.doesNotMatch(s, /[\r\n]/)
  }
  check(b.name, 80)
  check(b.audience, 110)
  check(b.hook, 130)
  check(b.description, 250)
  check(b.cta, 95)
  assert.equal(b.shots.length, 3)
  for (const shot of b.shots) check(shot, 150)
}

test('Diez conceptos con tres guiones completos y distintos por propuesta', () => {
  const names = new Set<string>()
  const hooks = new Set<string>()
  const audiences = new Set<string>()
  for (const o of run.ideas) {
    const scripts = angles.map((angle) => suggestBrief(o, angle))
    for (const b of scripts) {
      checkLengths(b)
      names.add(b.name)
      hooks.add(b.hook)
      audiences.add(b.audience)
      assert.ok(b.name.includes(o.en))
      assert.ok(b.description.includes(o.en))
      assert.match(b.audience, /^US /)
      assert.doesNotMatch(JSON.stringify(b), /https?:|…|\$\d|guarantee|best ever/i)
    }
    assert.equal(new Set(scripts.flatMap((b) => b.shots)).size, 9)
    assert.equal(new Set(scripts.map((b) => b.cta)).size, 3)
    assert.equal(new Set(scripts.map((b) => b.description)).size, 3)
  }
  assert.equal(names.size, 30)
  assert.equal(hooks.size, 30)
  assert.equal(audiences.size, 10)
})

test('Cada referencia internacional prepara tres guiones originales para el producto local', () => {
  const hooks = new Set<string>()
  const shots = new Set<string>()
  const audiences = new Set<string>()
  for (const entry of catalog) {
    const idea = toIdea(entry)
    for (const angle of angles) {
      const b = suggestBrief(idea, angle)
      checkLengths(b)
      assert.match(b.audience, /^US /)
      assert.notEqual(b.hook, idea.hook)
      assert.doesNotMatch(JSON.stringify(b), /https?:|…|guarantee|best ever/i)
      const draft = campaign(idea, { ...suggestions(), angle })
      assert.ok(draft.brief.includes(b.hook))
      assert.ok(!draft.brief.includes(entry.business))
      hooks.add(b.hook)
      b.shots.forEach((s) => shots.add(s))
      audiences.add(b.audience)
      if (entry.slug === 'fan-bag') {
        assert.match(b.description, /policies vary by venue/)
        assert.match(b.shots.join(' '), /insert/)
      }
      if (entry.slug === 'candle') assert.match(b.shots.join(' '), /pot/)
    }
  }
  assert.equal(hooks.size, catalog.length * 3)
  assert.equal(shots.size, catalog.length * 9)
  assert.equal(audiences.size, catalog.length)
})

test('La campaña de relevos muestra productos concretos y cada edición queda aislada', () => {
  const idea = run.ideas.find((o) => o.en === 'Family Handoff Board')!
  const demo = suggestBrief(idea, 'demo')
  assert.match(demo.audience, /parents/)
  assert.match(demo.shots[0], /board/)
  assert.match(demo.shots[1], /snack card/)
  assert.match(demo.shots[2], /on-duty card/)
  assert.match(suggestBrief(idea, 'compare').shots[0], /checklist/)
  demo.shots[0] = 'My one-off edit'
  assert.notEqual(suggestBrief(idea, 'demo').shots[0], demo.shots[0])
})

test('Una oportunidad futura conserva su nombre y gancho y adapta las tomas al tipo de negocio', () => {
  const options: [Opportunity['kind'], RegExp][] = [
    ['Software', /workspace/],
    ['Servicio', /sample request/],
    ['Producto', /physical detail/],
  ]
  for (const [kind, pattern] of options) {
    const o = {
      ...run.ideas[0],
      kind,
      en: 'City Pet Guide',
      sector: 'Mascotas',
      hook: 'Where can I take my dog this weekend?',
    }
    const demo = suggestBrief(o, 'demo')
    assert.equal(demo.hook, o.hook)
    assert.match(demo.audience, /pet owners/)
    assert.match(demo.shots.join(' '), pattern)
    for (const angle of angles) {
      const b = suggestBrief(o, angle)
      checkLengths(b)
      assert.ok(b.shots.join(' ').includes(o.en))
    }
  }
})

test('Nombres y ganchos extensos o vacíos siguen produciendo un borrador válido', () => {
  for (const kind of ['Producto', 'Software', 'Servicio'] as const) {
    for (const value of [' ', 'constructor', 'A'.repeat(52) + '🍋'.repeat(200), 'New product\n'.repeat(50)]) {
      for (const angle of angles) {
        const o = { ...run.ideas[0], en: value, hook: value, sector: 'constructor', kind }
        const b = suggestBrief(o, angle)
        checkLengths(b)
        assert.doesNotMatch(b.name, /[\uD800-\uDFFF]/u)
      }
    }
  }
})
