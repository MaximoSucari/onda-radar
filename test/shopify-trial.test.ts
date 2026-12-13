import assert from 'node:assert/strict'
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { test, type TestContext } from 'node:test'
import { shopifyDraftRoutes } from '../server/shopify-draft.ts'

// This executable and every file it can read are test fixtures. The real Shopify
// CLI and the user's store configuration are never used.
const stub = `#!/usr/bin/env node
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict')
const args=process.argv.slice(2), root=path.dirname(process.cwd())
const flag=name=>args[args.indexOf(name)+1]
assert.deepEqual(args.slice(0,2),['store','execute'])
assert.ok(args.includes('--no-input')&&args.includes('--json')&&args.includes('--no-color'))
assert.ok(!args.includes('--verbose')&&!args.includes('--variables')&&!args.includes('--query'))
assert.ok(!Object.keys(process.env).some(k=>k.startsWith('SHOPIFY_FLAG_')||k.includes('TOKEN')))
assert.equal(flag('--store'),'example-trial.myshopify.com')
assert.equal(flag('--version'),'2026-10')
assert.equal(fs.statSync(process.cwd()).mode & 0o077,0)
function read(name){
 const file=flag(name)
 assert.equal(fs.realpathSync(path.dirname(file)),process.cwd())
 assert.equal(fs.statSync(file).mode & 0o077,0)
 return fs.readFileSync(file,'utf8')
}
const q=read('--query-file'), vars=JSON.parse(read('--variable-file'))
const op=q.match(/^(query|mutation) (\\w+)/)[2]
assert.equal(args.includes('--allow-mutations'),['StageOndaImages','CreateOndaDraft'].includes(op))
fs.appendFileSync(root+'/calls',op+'\\n')
const cfg=JSON.parse(fs.readFileSync(root+'/mock.json','utf8'))
const variant={sku:'ONDA-8BAD003C3674',price:'24.00'}
const product={id:'gid://shopify/Product/33',title:'Relay',status:'DRAFT'}
const location={id:'gid://shopify/Location/2',name:'Miami',isActive:true,isFulfillmentService:false,fulfillsOnlineOrders:true}
let data
if(cfg.fail)throw Error('sensitive-cli-error')
if(op==='CheckDraftTarget'){
 assert.equal(vars.filter,'sku:"'+variant.sku+'"')
 data={shop:cfg.shop,currentAppInstallation:{accessScopes:cfg.scopes.map(handle=>({handle}))},
   productVariants:{nodes:[],pageInfo:{hasNextPage:false}}}
}else if(op==='OndaTestLocations'){
 data={locations:{nodes:[location]}}
}else if(op==='StageOndaImages'){
 data={stagedUploadsCreate:{userErrors:[],stagedTargets:[{
   url:'https://shopify-staged-uploads.storage.googleapis.com/tmp/2/product/test.png?mock',
   resourceUrl:'https://shopify-staged-uploads.storage.googleapis.com/tmp/2/product/test.png',
   parameters:[{name:'acl',value:'private'}]
 }]}}
}else if(op==='CreateOndaDraft'){
 assert.equal(vars.input.status,'DRAFT')
 assert.equal(vars.input.variants[0].published,false)
 assert.equal(vars.input.variants[0].inventoryQuantities[0].quantity,100)
 assert.equal(vars.input.files.length,1)
 assert.equal(vars.input.id,undefined)
 data={productSet:{userErrors:[],product:{...product,variants:{nodes:[variant]}}}}
}else if(op==='VerifyOndaDraft'){
 data={product:{...product,publishedAt:null,media:{nodes:[{id:'i1',mediaContentType:'IMAGE',status:'READY'}]},
  variants:{nodes:[{...variant,inventoryItem:{tracked:true,inventoryLevel:{location,quantities:[{name:'available',quantity:100}]}}}]}}}
}else throw Error('Unexpected command')
process.stdout.write(JSON.stringify({data,extensions:{}}))
`
const product = { title: 'Relay', description: 'This is a test', sku: 'ONDA-8BAD003C3674', price: 24 }
const full = { ...product, inventory: { ideaId: '8bad003c3674', units: 100 } }
const host = '127.0.0.1:4173'
const origin = 'http://' + host
type Output = {
  status: number
  body: {
    configured?: boolean
    store?: string
    trial?: boolean
    token?: string
    status?: string
    inventory?: { trial?: boolean }
  }
}
async function trial(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'onda-test-cli-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const bin = join(root, 'cli', 'node_modules', '.bin')
  const receipts = join(root, 'receipts')
  await mkdir(bin, { recursive: true })
  await writeFile(join(bin, 'shopify'), stub, { mode: 0o700 })
  const config = join(root, 'shopify-trial.json')
  const pin = {
    store: 'example-trial.myshopify.com',
    shopId: 'gid://shopify/Shop/101',
    expiresAt: Date.now() + 300000,
  }
  const save = () => writeFile(config, JSON.stringify(pin), { mode: 0o600 })
  const shop = {
    id: pin.shopId,
    myshopifyDomain: pin.store,
    currencyCode: 'USD',
    plan: { publicDisplayName: 'Trial', partnerDevelopment: false },
  }
  const data = { shop, fail: false, scopes: ['write_files', 'write_products', 'write_inventory'] }
  const calls = async () => readFile(join(root, 'calls'), 'utf8').catch(() => '')
  const uploads: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    assert.equal(init.method, 'PUT')
    assert.equal(
      url.href,
      'https://shopify-staged-uploads.storage.googleapis.com/tmp/2/product/test.png?mock',
    )
    uploads.push(url.href)
    return new Response(null, { status: 200 })
  })
  type Reply = ServerResponse & { out: Output }
  const route = shopifyDraftRoutes(
    (r, body, status = 200) => {
      ;(r as Reply).out = { status, body: body as Output['body'] }
    },
    receipts,
    {},
    async () => [{ name: 'test.png', mime: 'image/png', bytes: Buffer.from('89504e470d0a1a0a', 'hex') }],
    root,
  )
  async function call(suffix = '', input?: unknown) {
    await writeFile(join(root, 'mock.json'), JSON.stringify(data), { mode: 0o600 })
    const req = Readable.from(input ? [JSON.stringify(input)] : []) as IncomingMessage
    req.headers = { host, origin, 'content-type': 'application/json', 'x-onda-store': '1' }
    req.method = input ? 'POST' : 'GET'
    const res = { setHeader() {} } as unknown as Reply
    await route(req, res, new URL('/api/shopify-draft' + suffix, origin))
    assert.doesNotMatch(
      JSON.stringify(res.out),
      /sensitive-cli-error|mock\.json|shopify-request-|SHOPIFY_FLAG_/,
    )
    assert.deepEqual(
      (await readdir(root)).filter((s) => s.startsWith('shopify-request-')),
      [],
    )
    return res.out
  }
  async function review() {
    const { status, body } = await call('/review', full)
    assert.equal(status, 200)
    assert.equal(body.inventory?.trial, true)
    return { token: body.token, product, inventory: body.inventory, confirm: true, confirmMedia: true }
  }
  return { call, save, config, pin, shop, calls, data, uploads, review, receipts }
}
test('El transporte CLI requiere una autorización local privada, vigente y con dominio e ID válidos', async (t) => {
  const { call, pin, config, save, calls } = await trial(t)
  assert.equal((await call()).body.configured, false)
  await save()
  await chmod(config, 0o644)
  assert.equal((await call()).body.configured, false)
  await chmod(config, 0o600)
  for (const patch of [
    { expiresAt: Date.now() - 10 },
    { store: 'bad.example.org' },
    { shopId: '1' },
    { execute: 'command' },
  ]) {
    await writeFile(config, JSON.stringify({ ...pin, ...patch }))
    assert.equal((await call('/review', full)).status, 409)
  }
  await save()
  assert.deepEqual((await call()).body, { configured: true, store: pin.store, trial: true })
  assert.equal(await calls(), '')
})
test('CLI valida Trial, ID, dominio, permisos y moneda antes de aprobar. Nunca usa una cuenta de producción', async (t) => {
  const { call, save, shop, pin, calls, data, uploads } = await trial(t)
  await save()
  for (const name of ['Plus Trial', 'Basic', 'Development', '']) {
    shop.plan.publicDisplayName = name
    assert.equal((await call('/review', full)).status, 409)
    assert.equal((await call('/review', product)).status, 409)
  }
  shop.plan.publicDisplayName = 'Trial'
  shop.id = 'gid://shopify/Shop/2'
  assert.equal((await call('/review', full)).status, 409)
  shop.id = pin.shopId
  shop.myshopifyDomain = 'other.myshopify.com'
  assert.equal((await call('/review', full)).status, 409)
  shop.myshopifyDomain = pin.store
  shop.currencyCode = 'EUR'
  assert.equal((await call('/review', full)).status, 409)
  shop.currencyCode = 'USD'
  data.scopes = ['write_products']
  assert.equal((await call('/review', full)).status, 403)
  data.fail = true
  assert.equal((await call('/review', full)).status, 502)
  assert.doesNotMatch(await calls(), /Stage|Create/)
  assert.equal(uploads.length, 0)
})
test('Si vence la autorización o cambia el tipo de tienda tras revisar, el permiso no sirve para guardar', async (t) => {
  const { call, save, review, pin, shop, calls, uploads } = await trial(t)
  await save()
  const first = await review()
  shop.plan.publicDisplayName = 'Basic'
  assert.equal((await call('/create', first)).status, 409)
  shop.plan.publicDisplayName = 'Trial'
  const second = await review()
  pin.expiresAt = Date.now() - 1
  await save()
  assert.equal((await call('/create', second)).status, 409)
  assert.doesNotMatch(await calls(), /Stage|Create/)
  assert.equal(uploads.length, 0)
})
test('La CLI simulada usa archivos temporales privados, mutaciones limitadas y una verificación previa al comprobante', async (t) => {
  const { call, save, review, receipts, calls, uploads } = await trial(t)
  await save()
  const approved = await review()
  assert.equal(uploads.length, 0)
  const done = await call('/create', approved)
  assert.equal(done.status, 200)
  assert.equal(done.body.status, 'DRAFT')
  assert.equal((await call('/create', approved)).status, 409)
  assert.equal(uploads.length, 1)
  const ops = (await calls()).trim().split('\n')
  assert.deepEqual(ops, [
    'CheckDraftTarget',
    'OndaTestLocations',
    'CheckDraftTarget',
    'OndaTestLocations',
    'StageOndaImages',
    'CheckDraftTarget',
    'OndaTestLocations',
    'CreateOndaDraft',
    'VerifyOndaDraft',
  ])
  const proof = JSON.parse(await readFile(join(receipts, 'proof-' + full.inventory.ideaId + '.json'), 'utf8'))
  assert.equal(proof.images, 1)
  assert.equal(proof.units, 100)
  assert.equal(proof.productId, '33')
})
