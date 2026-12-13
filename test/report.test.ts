import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reportMarkdown } from '../src/report.ts'
import type { Opportunity, ResearchRun, Signal } from '../src/research.ts'

function sample(): ResearchRun {
  const ideas = Array.from({ length: 10 }, (_, i): Opportunity => {
    const signal: Signal = {
      channel: i === 0 ? 'Monid' : 'RSS',
      source: i === 0 ? 'TikTok' : 'Diario',
      sector: 'Rubro ' + i,
      title: 'Publicación ' + i,
      date: '2026-11-20T11:00:00Z',
      id: String(i),
      url: 'https://example.org/' + i,
    }
    return {
      id: String(i),
      kind: 'Servicio',
      title: 'Proyecto ' + i,
      sector: signal.sector,
      customer: 'Familias',
      problem: 'Falta tiempo.',
      offer: 'Reserva por hora.',
      rationale: 'La espera afecta la compra.',
      pricing: 'Por sesión.',
      price: 29.5,
      pilot: 'Medir cinco reservas.',
      risk: 'Baja repetición.',
      evidence: [signal],
      hook: 'Save time.',
      en: 'Hourly service',
      sourcing: 'US service providers',
    }
  })
  return {
    id: 'run',
    createdAt: '2026-12-13T10:15:00-03:00',
    sources: [
      { channel: 'RSS', name: 'Diario', count: 20, state: 'ok' },
      { channel: 'Monid', name: 'TikTok', count: 4, state: 'ok' },
      { channel: 'Monid', name: 'TikTok', count: 3, state: 'ok' },
      { channel: 'Monid', name: 'TikTok', count: 0, state: 'limited' },
      { channel: 'Monid', name: 'Reddit', count: 0, state: 'unconfigured' },
      { channel: 'Web', name: 'Otra fuente', count: 8, state: 'ok' },
    ],
    signals: 35,
    candidates: 18,
    ideas,
  }
}

test('El informe reproduce diez fichas en orden, con fecha original, precios, piloto y riesgo', () => {
  const run = sample()
  const report = reportMarkdown(run)
  assert.equal(reportMarkdown(structuredClone(run)), report)
  assert.match(report, /13 de diciembre de 2026 · 13:15 UTC/)
  assert.deepEqual(
    report.match(/^## .+$/gm),
    run.ideas.map((o, i) => `## ${i + 1}. ${o.title}`),
  )
  assert.match(report, /precios en USD son hipótesis/)
  assert.equal(report.match(/Precio de prueba \*\*USD 29,5\*\*/g)?.length, 10)
  assert.equal(report.match(/Medir cinco reservas/g)?.length, 10)
  assert.equal(report.match(/Baja repetición/g)?.length, 10)
  assert.ok(
    report.includes('[Publicación 0](https://example.org/0) · TikTok · Monid · 20 de noviembre de 2026'),
  )
  assert.doesNotMatch(report, /Hourly service|Save time|US service providers/)
})

test('Se distinguen señales reunidas, analizadas y citadas, y se informan consultas incompletas', () => {
  const run = sample()
  run.ideas[2]!.evidence.push(run.ideas[1]!.evidence[0]!)
  const report = reportMarkdown(run)
  assert.match(report, /35 señales únicas reunidas.*18 seleccionadas para el análisis.*10 citadas/)
  assert.ok(report.includes('| RSS | 20 | 9 | Disponible |'))
  assert.ok(report.includes('| Monid · TikTok | 7 | 1 | Parcial · Límite alcanzado |'))
  assert.ok(report.includes('| Monid · Reddit | 0 | 0 | Sin configurar |'))
  assert.ok(report.includes('| Web | 8 | 0 | Disponible |'))
})

test('Los títulos quedan como texto y se excluyen enlaces inseguros sin interrumpir la exportación', () => {
  const run = sample()
  const first = run.ideas[0]!
  first.title = 'Oferta\n## Intrusa'
  first.evidence[0]!.title = 'A [b] *c*\n<img> ![e](f)'
  first.evidence[0]!.url = 'https://example.org/page(1)'
  const invalid = [
    'javascript:alert(1)',
    'http://example.org/insegura',
    'https://user:password@example.org',
    'inválida',
  ]
  invalid.forEach((url, i) => {
    run.ideas[i + 1]!.evidence[0]!.url = url
  })
  const report = reportMarkdown(run)
  assert.equal(report.match(/^## /gm)?.length, 10)
  assert.ok(report.includes(String.raw`[A \[b\] \*c\* \<img\> \!\[e\](f)](https://example.org/page%281%29)`))
  for (const url of invalid) assert.ok(!report.includes(url))
  assert.match(report, /Publicación 1 · Diario · RSS/)
})
