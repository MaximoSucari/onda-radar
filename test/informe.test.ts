import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import type { ResearchRun } from '../src/research.ts'
import { reportMarkdown } from '../src/report.ts'
import { lookup } from '../server/supply.ts'

test('El informe de diez productos conserva nueve rubros y citas de las tres redes sin repetir fuentes', async () => {
  const run: ResearchRun = JSON.parse(await readFile('data/ultimo-informe.json', 'utf8'))
  const archive: ResearchRun = JSON.parse(await readFile('data/archivo-usa.json', 'utf8'))
  assert.equal(run.ideas.length, 10)
  assert.equal(new Set(run.ideas.map((i) => i.sector)).size, 9)
  assert.equal(new Set(run.ideas.map((i) => i.id)).size, 10)
  assert.equal(new Set(run.ideas.map((i) => i.en)).size, 10)
  assert.equal(run.ideas[0].en, 'Sunset Graphic Tee')
  assert.equal(run.ideas[1].en, 'Family Handoff Board')
  assert.deepEqual(
    run.ideas[1],
    archive.ideas.find((o) => o.id === '8bad003c3674'),
  )
  assert.equal(new Set(archive.ideas.map((i) => i.sector)).size, 10)
  assert.ok(run.ideas.every((o) => o.kind === 'Producto' && o.price > 0 && o.evidence.length >= 2))
  assert.equal(
    run.sources.reduce((n, i) => n + i.count, 0),
    run.signals,
  )
  const refs = run.ideas.flatMap((o) => o.evidence)
  assert.equal(new Set(refs.map((e) => e.id)).size, refs.length)
  assert.equal(new Set(refs.map((e) => e.url)).size, refs.length)
  assert.ok(refs.length <= run.candidates && run.candidates <= run.signals)
  for (const o of run.ideas) assert.ok(o.evidence.some((e) => e.sector === o.sector))
  for (const e of refs) {
    assert.equal(new URL(e.url).protocol, 'https:')
    if (e.date) {
      const elapsed = Date.parse(run.createdAt) - Date.parse(e.date)
      assert.ok(elapsed >= 0 && elapsed <= 45 * 86400000)
    } else assert.equal(e.window, 'last-month')
  }
  for (const source of ['Reddit', 'TikTok', 'YouTube'])
    assert.ok(refs.some((e) => e.channel === 'Monid' && e.source === source))
  assert.equal(reportMarkdown(run), await readFile('planes/usa/ideas.md', 'utf8'))
})

test('Las referencias guardadas de ambos informes siguen resolviendo al producto o servicio original', async () => {
  for (const name of ['ultimo-informe', 'archivo-usa']) {
    const run: ResearchRun = JSON.parse(await readFile('data/' + name + '.json', 'utf8'))
    for (const item of run.ideas) assert.deepEqual(await lookup(item.id), item)
  }
})
