import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import type { ResearchRun } from '../src/research.ts'
import { reportMarkdown } from '../src/report.ts'

test('El informe portable corresponde al JSON, con 10 rubros y citas reales de las tres redes', async () => {
  const run: ResearchRun = JSON.parse(await readFile('data/ultimo-informe.json', 'utf8'))
  assert.equal(run.ideas.length, 10)
  assert.equal(new Set(run.ideas.map((i) => i.sector)).size, 10)
  assert.equal(
    run.sources.reduce((n, i) => n + i.count, 0),
    run.signals,
  )
  const refs = run.ideas.flatMap((o) => o.evidence)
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
