import { marketEntry } from './markets.ts'
import type { Opportunity } from './research.ts'

export type StoreCopy = {
  brand: string
  title: string
  tagline: string
  description: string
  benefits: [string, string, string]
  includes: string
  category: string
  sku: string
}

type Listing = Omit<StoreCopy, 'sku'>

// The selling unit belongs to the offer. Supplier packs, fees and order minimums stay out of the listing.
const listings = new Map<string, Listing>([
  [
    'Sunset Graphic Tee',
    {
      brand: 'Last Light',
      title: 'Sunset Graphic Tee',
      tagline: 'The view is on the back.',
      description:
        'A terracotta sun dips behind a mountain ridge on the back of this charcoal tee. The relaxed cut leaves room to wear it loose over your favorite jeans.',
      benefits: ['Garment-dyed cotton', 'Relaxed fit', 'Large back graphic'],
      includes: 'One short-sleeve cotton tee with a mountain sunset print.',
      category: 'Graphic tees',
    },
  ],
  [
    'Croissant Dad Hat',
    {
      brand: 'Morning Crumb',
      title: 'Croissant Dad Hat',
      tagline: 'A little butter for your coffee run.',
      description:
        'A tiny cream croissant sits just above the brim of this pine green cotton cap. Adjust the back strap and head to your neighborhood bakery.',
      benefits: ['Low crown', 'Adjustable back strap', 'Embroidered croissant'],
      includes: 'One green cotton cap with a curved brim.',
      category: 'Hats',
    },
  ],
  [
    'Market Tomato Tote',
    {
      brand: 'Vine & Vine',
      title: 'Market Tomato Tote',
      tagline: 'Bring tomatoes even in January.',
      description:
        'Three ripe tomatoes hang from a leafy vine on this natural cotton tote. Slip the long handles over your shoulder and leave both hands free to pick out produce.',
      benefits: ['Cotton twill', 'Shoulder-length handles', 'Wide base for groceries'],
      includes: 'One cotton tote with a tomato vine print.',
      category: 'Market totes',
    },
  ],
  [
    'Cherry Stripe Pouch',
    {
      brand: 'Poppy Stripe',
      title: 'Cherry Stripe Pouch',
      tagline: 'Spot your essentials in a crowded bag.',
      description:
        'Cherry red and pink stripes make this little pouch easy to pick out. Unzip it on the counter and spread the base to see your daily essentials.',
      benefits: ['Wide base', 'Zip closure', 'Bold two-tone stripes'],
      includes: 'One red and pink striped zip pouch.',
      category: 'Travel pouches',
    },
  ],
  [
    'Coast Weekender',
    {
      brand: 'Port Sunday',
      title: 'Coast Weekender',
      tagline: 'Friday night to Sunday morning.',
      description:
        'Blue and cream stripes bring a little beach to the train platform. The wide opening makes it easy to lay out a change of clothes and keep a book on top.',
      benefits: ['Rope handles', 'Wide opening', 'Blue and cream stripes'],
      includes: 'One striped weekend bag with rope handles.',
      category: 'Travel bags',
    },
  ],
  [
    'Picnic Dog Bandana',
    {
      brand: 'Picnic Pup',
      title: 'Picnic Dog Bandana',
      tagline: 'Save a spot on the picnic blanket.',
      description:
        'Sunny yellow checks frame your pup’s face for a park photo. Measure your dog’s neck before choosing a size.',
      benefits: ['Yellow gingham print', 'Soft fabric', 'Fold to adjust the drop'],
      includes: 'One yellow and white dog bandana. Collar not included.',
      category: 'Pet accessories',
    },
  ],
  [
    'Lilac Steel Tumbler',
    {
      brand: 'Lilac Day',
      title: 'Lilac Steel Tumbler',
      tagline: 'That lilac one on the desk is yours.',
      description:
        'Give your drink a spot of color with this lilac stainless steel tumbler. The clear lid lets you check how much is left between refills.',
      benefits: ['20 oz capacity', 'Double-wall insulation', 'Clear press-in lid'],
      includes: 'One 20 oz stainless steel tumbler with a lid. Straw shown for styling only.',
      category: 'Drinkware',
    },
  ],
  [
    'Cherry Crewneck',
    {
      brand: 'Cherry Pair',
      title: 'Cherry Crewneck',
      tagline: 'Two little cherries on a gray day.',
      description:
        'A pair of cherries adds a flash of red to the left chest of this gray crewneck. Layer the cotton-blend sweatshirt over a tee or wear it on its own.',
      benefits: ['Embroidered cherries', 'Classic unisex fit', 'Ribbed crew neckline'],
      includes: 'One gray crewneck sweatshirt with cherry embroidery.',
      category: 'Sweatshirts',
    },
  ],
  [
    'Pace Belt Bag',
    {
      brand: 'Pace Loop',
      title: 'Pace Belt Bag',
      tagline: 'A pocket for your pocketless shorts.',
      description:
        'Clip this black belt bag around your waist and zip your essentials inside. Adjust the strap before you head out and check the fit of your phone with its case.',
      benefits: ['Adjustable strap', 'Zip pocket', 'Hands-free carry'],
      includes: 'One black belt bag. Phone shown for scale only.',
      category: 'Belt bags',
    },
  ],
  [
    'Shift Sales Reconciliation',
    {
      brand: 'Tillmark',
      title: 'Shift Sales Review',
      tagline: 'Find receipts that still need a shift.',
      description:
        'Import your sales file and match each transaction to a shift. Review any gaps with your team before closing the week.',
      benefits: ['Import register sales', 'Match transactions to shifts', 'Flag unassigned receipts'],
      includes: 'One month of access for one store location.',
      category: 'Retail software',
    },
  ],
  [
    'Family Handoff Board',
    {
      brand: 'Relay',
      title: 'The Handoff Board',
      tagline: 'Who’s on snack duty? Check the fridge.',
      description:
        'Move the task cards to show who’s on duty and write down when you’ll switch. When plans change, swap a card or wipe the board clean.',
      benefits: ['See who’s on duty', 'Set a time to switch', 'Reuse the cards each day'],
      includes: 'One 8.5 × 11 inch magnetic dry erase board, a marker and reusable task cards.',
      category: 'Family organization',
    },
  ],
  [
    'Screw Identification Card',
    {
      brand: 'Bench Index',
      title: 'Wood Screw Pocket Guide',
      tagline: 'Take the guesswork out of a drawer of loose screws.',
      description:
        'Hold a wood screw against the printed guide to see where to start measuring. Compare the drive profiles and thread patterns before your next hardware run.',
      benefits: ['Check the head profile', 'Match the driver shape', 'Compare full and partial threads'],
      includes: 'One pocket reference card for woodworking screws.',
      category: 'Workshop tools',
    },
  ],
  [
    'Project Pause Trays',
    {
      brand: 'In Pieces',
      title: 'Project Pause Trays',
      tagline: 'Make room for dinner without losing your place.',
      description:
        'Give each unfinished craft its own tray. Slide the dividers into place, jot down your next step and stack the trays until you’re ready to pick up again.',
      benefits: ['Separate small supplies', 'Keep a note with each project', 'Stack trays between sessions'],
      includes: '3 stackable trays with lids, movable dividers and project cards.',
      category: 'Craft storage',
    },
  ],
  [
    'Shared Finish Run Planner',
    {
      brand: 'Meetback',
      title: 'Run Club Route Planner',
      tagline: 'Different paces. One finish time.',
      description:
        'Choose how long the club wants to run and enter each group’s pace. Get an out-and-back route for each group with a shared time to meet again.',
      benefits: ['Plan by running time', 'See each group’s turnaround', 'Set a common meeting time'],
      includes: 'One month of route planning for one running club.',
      category: 'Club software',
    },
  ],
  [
    'Packed Jacket Measurements',
    {
      brand: 'Fold Study',
      title: 'Packed Jacket Measurements',
      tagline: 'Show shoppers how much room a jacket takes up.',
      description:
        'We fold and measure five jacket styles at your store using the same method for each one. Add the photos and measurements to your listings so travelers can compare packed sizes.',
      benefits: [
        'Photos with a scale reference',
        'Folded dimensions for each style',
        'Packed volume measurements',
      ],
      includes: 'One measurement session for 5 jacket styles at one store.',
      category: 'Retail services',
    },
  ],
  [
    'Beverage Shelf Counter',
    {
      brand: 'Shelf Check',
      title: 'Office Fridge Inventory',
      tagline: 'Turn one fridge photo into a restock list.',
      description:
        'Compare a photo of the drinks shelf with a grid of its usual layout. Check the gaps and correct the count before making your shopping list.',
      benefits: ['Match drinks to shelf positions', 'Review empty spots', 'Build a restock list'],
      includes: 'One month of access for one office fridge.',
      category: 'Office software',
    },
  ],
  [
    'Rebloom Care Tags',
    {
      brand: 'Second Bloom',
      title: 'After-Bloom Care Tags',
      tagline: 'Give customers a plan for the weeks after flowering.',
      description:
        'Send each plant home with a printed calendar tailored to its species. Customers can check off visible changes as they follow the care schedule.',
      benefits: [
        'Care by plant species',
        'A calendar for after flowering',
        'Check boxes for visible changes',
      ],
      includes: '50 printed plant care tags customized for your nursery.',
      category: 'Nursery supplies',
    },
  ],
  [
    'Promotion Summary Audit',
    {
      brand: 'Small Print',
      title: 'Email Summary Review',
      tagline: 'Do the terms of your offer make it into the summary?',
      description:
        'We compare three promotional emails with their automated summaries. You get a list of missing details and revised copy to test for each email.',
      benefits: ['Compare originals and summaries', 'Spot missing offer terms', 'Retest with revised copy'],
      includes: 'One review covering 3 promotional emails.',
      category: 'Email services',
    },
  ],
  [
    'Open Jar Dinner Planner',
    {
      brand: 'Jarful',
      title: 'Open Jar Dinner Planner',
      tagline: 'Two dinner ideas for that half-full jar.',
      description:
        'Tell us what’s in the jar, how much is left and how many people are eating. Get two dinner ideas and a short list of groceries to round them out.',
      benefits: ['Start with what’s open', 'Plan for your household', 'See what else to buy'],
      includes: '7 days of access to the dinner planner.',
      category: 'Meal planning',
    },
  ],
])

function newListing(o: Opportunity): Listing {
  const title = o.en.trim()
  const hook = o.hook.trim()
  // Future runs have an English title and hook, but their detailed offer terms are in Spanish.
  const category = { Producto: 'Products', Software: 'Software', Servicio: 'Services' }[o.kind]
  const topics: Record<Opportunity['kind'], Listing['benefits']> = {
    Producto: ['Review the product', 'Choose a quantity', 'Check your order total'],
    Software: ['Review the plan', 'Choose a quantity', 'Check your order total'],
    Servicio: ['Review the service', 'Choose a quantity', 'Check your order total'],
  }
  return {
    brand: 'Onda',
    title,
    tagline: hook,
    description: 'Explore ' + title + ' and review the details before placing a test order.',
    benefits: topics[o.kind],
    includes: title + ' · ' + category,
    category,
  }
}

export function storeCopy(o: Opportunity): StoreCopy {
  const entry = marketEntry(o.id)
  const listing: Listing = entry
    ? {
        brand: 'Onda',
        title: entry.en,
        tagline: entry.en,
        description: entry.copy,
        includes: 'AI-generated concept images. Coming soon.',
        benefits: ['New collection', 'Coming soon', 'Product details pending'],
        category: 'Collection',
      }
    : (listings.get(o.en) ?? newListing(o))
  return {
    ...listing,
    benefits: [...listing.benefits],
    sku: 'ONDA-' + o.id.toUpperCase(),
  }
}
