import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { prepareBusiness } from '../src/engine.ts'
import type { ResearchRun } from '../src/research.ts'
import { storeCopy } from '../src/store-copy.ts'

const { ideas }: ResearchRun = JSON.parse(await readFile('data/ultimo-informe.json', 'utf8'))

test('Cada ficha conserva el SKU físico y separa el precio y la entrega del texto comercial', () => {
  const items = ideas.map(storeCopy)
  assert.equal(items.length, 10)
  assert.equal(new Set(items.map((i) => i.brand)).size, 10)
  assert.equal(new Set(items.map((i) => i.sku)).size, 10)
  for (const idea of ideas) {
    const item = storeCopy(idea)
    assert.match(item.sku, /^ONDA-[A-Z0-9]+$/)
    const sku = prepareBusiness(idea).model.sku
    if (sku) assert.equal(item.sku, sku)
    assert.ok(item.title.length <= 40)
    assert.equal(new Set(item.benefits).size, 3)
    assert.doesNotMatch(JSON.stringify(item), /\$|USD|free shipping|guaranteed|reviews|discount|https?:/i)
    for (const value of Object.values(item).flat()) assert.ok(value.trim().length)
  }
})

test('Cada producto se describe por unidad y distingue los accesorios ilustrativos', () => {
  const copy = (name: string) => storeCopy(ideas.find((o) => o.en === name)!)
  for (const idea of ideas) {
    const item = storeCopy(idea)
    if (idea.en === 'Family Handoff Board') continue
    assert.equal(item.title, idea.en)
    assert.match(item.includes, /^One /)
    assert.notEqual(item.brand, 'Onda')
    assert.doesNotMatch(JSON.stringify(item), /leakproof|bounce.free|all phones|carry.on approved|quilted/i)
  }
  assert.match(copy('Sunset Graphic Tee').description, /terracotta sun.*mountain.*back/)
  assert.match(copy('Croissant Dad Hat').description, /croissant.*pine green/)
  assert.match(copy('Market Tomato Tote').includes, /cotton.*tomato/)
  assert.match(copy('Cherry Stripe Pouch').includes, /striped zip pouch/)
  assert.match(copy('Coast Weekender').includes, /rope handles/)
  assert.match(copy('Picnic Dog Bandana').includes, /dog bandana/)
  assert.match(copy('Lilac Steel Tumbler').includes, /20 oz.*Straw shown for styling only/)
  assert.match(copy('Cherry Crewneck').includes, /cherry embroidery/)
  assert.match(copy('Pace Belt Bag').includes, /Phone shown for scale only/)
  const board = copy('Family Handoff Board')
  assert.equal(board.brand, 'Relay')
  assert.equal(board.title, 'The Handoff Board')
  assert.match(board.includes, /8\.5 × 11.*magnetic.*marker.*task cards/)
  board.benefits[0] = 'Changed'
  assert.notEqual(copy('Family Handoff Board').benefits[0], 'Changed')
})

test('Las propuestas anteriores mantienen su unidad comercial al reabrir un proyecto guardado', () => {
  const copy = (en: string) => storeCopy({ ...ideas[0], en })
  assert.match(copy('Project Pause Trays').includes, /3 stackable trays/)
  assert.match(copy('Rebloom Care Tags').includes, /50 printed/)
  assert.match(copy('Screw Identification Card').includes, /One pocket/)
  assert.match(copy('Packed Jacket Measurements').includes, /5 jacket styles at one store/)
  assert.match(copy('Promotion Summary Audit').includes, /3 promotional emails/)
  assert.match(copy('Open Jar Dinner Planner').includes, /7 days/)
  assert.match(copy('Beverage Shelf Counter').includes, /One month.*one office fridge/)
  assert.match(copy('Shift Sales Reconciliation').includes, /One month.*one store/)
  assert.match(copy('Shared Finish Run Planner').includes, /One month.*one running club/)
})

test('Las ideas nuevas reutilizan su título y gancho en inglés sin atribuirles especificaciones de otra marca', () => {
  for (const kind of ['Producto', 'Software', 'Servicio'] as const) {
    const idea = { ...ideas[0], kind, en: 'Desk Timer', hook: 'Make time for your next break.' }
    const item = storeCopy(idea)
    assert.equal(item.title, idea.en)
    assert.equal(item.tagline, idea.hook)
    assert.equal(item.brand, 'Onda')
    assert.equal(item.benefits.length, 3)
    assert.doesNotMatch(item.includes, /month|days|trial|pack/i)
  }
})
