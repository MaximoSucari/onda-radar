import { searchShop } from './shop-catalog.ts'
import { lookup } from './supply.ts'

// A single product search initiated explicitly by the buyer. Never write listings to the offer cache.
export async function samples(id: string, shop = searchShop) {
  if (!/^[a-f0-9]{12}$/.test(id)) return
  const idea = await lookup(id)
  if (!idea || idea.kind !== 'Producto') return
  const query =
    idea.sourcing
      .replace(/\b(US|USA|wholesale|suppliers?|manufacturers?|printing)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim() || idea.en
  return { query, items: await shop(query.slice(0, 180)) }
}
