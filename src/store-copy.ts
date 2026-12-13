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
  const listing = listings.get(o.en) ?? newListing(o)
  return {
    ...listing,
    benefits: [...listing.benefits],
    sku: 'ONDA-' + o.id.toUpperCase(),
  }
}
