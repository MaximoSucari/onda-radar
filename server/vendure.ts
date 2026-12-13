import 'reflect-metadata'
import { randomUUID } from 'node:crypto'
import { mkdir, open } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import {
  AssetService,
  Channel,
  ChannelService,
  CurrencyCode,
  DefaultLogger,
  LanguageCode,
  LogLevel,
  ProductService,
  ProductVariantService,
  RequestContextService,
  StockLevelService,
  StockLocationService,
  StockMovementService,
  TaxCategoryService,
  TransactionalConnection,
  ZoneService,
  bootstrapWorker,
  type RequestContext,
} from '@vendure/core'
import { GlobalFlag } from '@vendure/common/lib/generated-types'
import { LocalAssetStorageStrategy, SharpAssetPreviewStrategy } from '@vendure/asset-server-plugin'
import { productImages } from './product-images.ts'
import { shopProduct, totals, type CatalogEntry, type PilotShop } from '../src/commerce.ts'

// Vendure runs as a standalone application context. There is no HTTP listener,
// publicly accessible asset directory, checkout provider, email plugin or search index.
export async function openEngine(dir: string) {
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const database = join(dir, 'catalog.db')
  const file = await open(database, 'a', 0o600)
  await file.close()
  const storage = new LocalAssetStorageStrategy(join(dir, 'assets'))
  const { app } = await bootstrapWorker(
    {
      logger: new DefaultLogger({ level: LogLevel.Error }),
      dbConnectionOptions: { type: 'better-sqlite3', database, synchronize: true },
      authOptions: {
        superadminCredentials: { identifier: 'onda-local', password: randomUUID() },
        cookieOptions: { secret: randomUUID() },
      },
      assetOptions: { assetStorageStrategy: storage, assetPreviewStrategy: new SharpAssetPreviewStrategy() },
      paymentOptions: { paymentMethodHandlers: [] },
    },
    { nestApplicationContextOptions: { abortOnError: false } },
  )
  const contexts = app.get(RequestContextService),
    db = app.get(TransactionalConnection)
  const products = app.get(ProductService),
    variants = app.get(ProductVariantService),
    levels = app.get(StockLevelService)
  const base = await contexts.create({
    apiType: 'admin',
    currencyCode: CurrencyCode.USD,
    languageCode: LanguageCode.en,
  })
  const zoneService = app.get(ZoneService)
  const zone =
    (await zoneService.findAll(base)).items[0] ??
    (await zoneService.create(base, { name: 'US demo', memberIds: [] }))
  const taxes = app.get(TaxCategoryService)
  const tax =
    (await taxes.findAll(base)).items[0] ?? (await taxes.create(base, { name: 'Demo', isDefault: true }))
  const slug = (id: string) => 'onda-' + id
  const isSource = (id: string, name: string) => name.startsWith(id + '-') && /^[-a-z0-9]+\.png$/.test(name)
  async function context(id: string, create: boolean) {
    const code = slug(id)
    // RequestContextService uses a supplied channel as-is. USD pricing needs its tax zone
    // even when retrieving disabled variants from a previously created shop.
    const existing = await db
      .getRepository(base, Channel)
      .findOne({ where: { code }, relations: { defaultTaxZone: true, defaultShippingZone: true } })
    if (!existing && !create) return
    const channel =
      existing ??
      (await app.get(ChannelService).create(base, {
        code,
        token: randomUUID(),
        defaultCurrencyCode: CurrencyCode.USD,
        defaultLanguageCode: LanguageCode.en,
        availableLanguageCodes: [LanguageCode.en],
        availableCurrencyCodes: [CurrencyCode.USD],
        pricesIncludeTax: false,
        defaultTaxZoneId: zone.id,
        defaultShippingZoneId: zone.id,
        trackInventory: true,
      }))
    if (!('id' in channel)) throw Error('No se pudo crear el canal.')
    return contexts.create({ apiType: 'admin', channelOrToken: channel })
  }
  async function add(ctx: RequestContext, shop: PilotShop) {
    const { id, plan } = shop
    const item = shopProduct(plan)
    const images = await productImages(plan.ideaId)
    const files: string[] = []
    try {
      await db.withTransaction(ctx, async (c) => {
        const location = await app.get(StockLocationService).create(c, {
          name: plan.listing.brand + ' · ' + id.slice(0, 8),
          description: 'Inventario de prueba',
        })
        const assetIds = []
        for (const image of images) {
          const asset = await app
            .get(AssetService)
            .createFromFileStream(Readable.from(image.bytes), id + '-' + image.name, c)
          if (!('id' in asset)) throw Error('Archivo de producto no admitido.')
          files.push(asset.source, asset.preview)
          assetIds.push(asset.id)
        }
        const languageCode = LanguageCode.en,
          name = item.title
        const p = await products.create(c, {
          enabled: false,
          assetIds,
          featuredAssetId: assetIds[0],
          translations: [{ languageCode, name, slug: slug(id), description: item.description }],
        })
        await variants.create(c, [
          {
            productId: p.id,
            enabled: false,
            sku: item.sku,
            taxCategoryId: tax.id,
            price: Math.round(item.price * 100),
            stockLevels: [{ stockLocationId: location.id, stockOnHand: totals(shop).remaining }],
            trackInventory: GlobalFlag.TRUE,
            translations: [{ languageCode, name }],
          },
        ])
      })
    } catch (e) {
      await Promise.allSettled(files.map((file) => storage.deleteFile(file)))
      throw e
    }
  }
  async function sync(shop: PilotShop, write: boolean): Promise<CatalogEntry | undefined> {
    const { id, plan } = shop
    const target = totals(shop).remaining
    if (!Number.isSafeInteger(target) || target < 0 || target > plan.units)
      throw Error('Inventario de prueba inválido.')
    const ctx = await context(id, write)
    if (!ctx) return
    const read = () => products.findOneBySlug(ctx, slug(id), ['variants', 'assets', 'assets.asset'])
    let p = await read()
    if (!p && write) {
      await add(ctx, shop)
      p = await read()
    }
    if (!p || p.enabled || p.variants.length !== 1 || !p.assets.length)
      throw Error('Producto de prueba sin verificar.')
    const images = p.assets.toSorted((a, b) => a.position - b.position)
    for (const [index, { asset, position }] of images.entries()) {
      if (position !== index || !isSource(id, asset.source) || !(await storage.fileExists(asset.source)))
        throw Error('No se pudo verificar la imagen de producto.')
    }
    const v = await variants.findOne(ctx, p.variants[0].id)
    if (
      !v ||
      v.enabled ||
      v.trackInventory !== GlobalFlag.TRUE ||
      v.sku !== plan.listing.sku ||
      v.currencyCode !== CurrencyCode.USD ||
      v.price !== Math.round(plan.price * 100) ||
      p.name !== plan.listing.title ||
      p.description !== shopProduct(plan).description
    )
      throw Error('La ficha dejó de coincidir.')
    // Local test receipts drive stock movements. Replaying an order sets the same
    // absolute number, so a retry can never remove a second unit.
    const levelsNow = await levels.getStockLevelsForVariant(ctx, v.id)
    if (levelsNow.length !== 1 || levelsNow[0].stockAllocated !== 0)
      throw Error('Ubicación de inventario ambigua.')
    let available = levelsNow[0].stockOnHand
    if (available !== target && write) {
      await db.withTransaction(ctx, (c) =>
        app
          .get(StockMovementService)
          .adjustProductVariantStock(c, v.id, [
            { stockLocationId: levelsNow[0].stockLocationId, stockOnHand: target },
          ]),
      )
      available = (await levels.getAvailableStock(ctx, v.id)).stockOnHand
    }
    if (available !== target) throw Error('No se pudo verificar el stock de la tienda.')
    return {
      engine: 'Vendure',
      channel: ctx.channel.code,
      productId: String(p.id),
      variantId: String(v.id),
      title: p.name,
      description: p.description,
      sku: v.sku,
      price: v.price / 100,
      available,
      enabled: false,
      images: images.map(({ position }) => '/api/pilots/' + id + '/images/' + position),
    }
  }
  async function image(id: string, index: number) {
    const ctx = await context(id, false)
    if (!ctx) return
    const p = await products.findOneBySlug(ctx, slug(id), ['assets', 'assets.asset'])
    const source = p?.assets.find((item) => item.position === index)?.asset.source
    if (!source || p?.enabled || !isSource(id, source)) return
    return storage.readFileToBuffer(source)
  }
  return { sync, image, close: () => app.close() }
}
