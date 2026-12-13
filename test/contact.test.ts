import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { verifiedContact } from '../server/contact.ts'
import { singleAddress, hostOf } from '../src/quotes.ts'
import type { Vendor } from '../src/supply.ts'
test('Un correo comercial requiere evidencia textual y dominio oficial', () => {
  const vendor = { vendor: 'Acme', url: 'https://www.example.org/products' } as Vendor
  const source = 'https://example.org/contact'
  const input = { email: 'sales@example.org', source }
  const proof = new Map([[source, 'Our sales team: sales@example.org. Contact us. name@example.org']])
  assert.equal(verifiedContact(vendor, input, proof)?.email, input.email)
  assert.equal(verifiedContact(vendor, { ...input, email: 'name@example.org' }, proof), undefined)
  assert.equal(verifiedContact(vendor, { ...input, email: 'info@example.org' }, proof), undefined)
  assert.equal(verifiedContact(vendor, { ...input, source: 'https://another.org/' }, proof), undefined)
  assert.equal(verifiedContact(vendor, input, new Map()), undefined)
})
test('Todos los contactos guardados tienen una fuente oficial por dominio', async () => {
  const contacts = JSON.parse(await readFile('data/contactos-usa.json', 'utf8'))
  const domains = new Set<string>()
  for (const c of contacts) {
    assert.ok(singleAddress(c.email))
    assert.equal(hostOf(c.source), c.domain)
    assert.equal(c.email.split('@')[1], c.domain)
    assert.equal(domains.has(c.domain), false)
    domains.add(c.domain)
  }
})
