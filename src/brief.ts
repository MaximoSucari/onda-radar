import type { Opportunity } from './research.ts'

export type Angle = 'demo' | 'problem' | 'compare'
export type Brief = {
  name: string
  audience: string
  hook: string
  shots: [string, string, string]
  cta: string
  description: string
}

// One line to say, three shots to film and a closing invitation.
type Script = [hook: string, open: string, action: string, reveal: string, cta: string]
type Concept = { audience: string; focus: string } & Record<Angle, Script>

const concepts: Record<string, Concept> = {
  'Shift Sales Reconciliation': {
    audience: 'US store managers closing out weekly sales for seasonal teams on commission.',
    focus:
      'Follow one sample receipt from the register to a shift. Use fictional names and numbers throughout.',
    demo: [
      'Can you spot the one sale that still needs a shift?',
      'Zoom in on a sample sales file with three receipts and one blank shift.',
      'Import the file and open the list of unassigned sales.',
      'Match the receipt time to a sample shift and show the updated row.',
      'Save this check for your next weekly close.',
    ],
    problem: [
      'Two people worked Friday afternoon. Who gets credit for that last sale?',
      'Show a receipt printed just as two shifts overlap on a sample schedule.',
      'Open the flagged sale and point to the missing assignment.',
      'Check the handoff note before picking the right shift. Leave it open if the note is missing.',
      'What does your team do when shifts overlap?',
    ],
    compare: [
      'Same register export, two ways to find a missing shift.',
      'Put a sample sales sheet on the left and the imported file on the right.',
      'Filter the sheet for blanks, then open the app’s unassigned list.',
      'Check both results against the same receipt numbers and show what each caught.',
      'Try this comparison with a few sample receipts.',
    ],
  },
  'Family Handoff Board': {
    audience: 'US parents and caregivers who share the after-school rush with another adult.',
    focus:
      'Film two adults sharing one busy afternoon. Keep the task cards and the handoff time easy to read.',
    demo: [
      'Who’s on snack duty while I get ten minutes to myself?',
      'Pan from a lunchbox and a kitchen timer to the handoff board on the fridge.',
      'Move the snack card to one adult’s column and write the switch time.',
      'When the timer rings, have both adults swap the on-duty card in one shot.',
      'Save this for the next afternoon you split snack duty.',
    ],
    problem: [
      'Everyone’s asking for something, and both adults think the other one has it.',
      'Stage two adults reaching for the same snack while a laundry basket sits untouched.',
      'Pause on the kitchen counter. Give each task a card and agree on who gets a break first.',
      'Show one adult taking the snack card while the other sets a timer for a break.',
      'Which afternoon task would you put on the board first?',
    ],
    compare: [
      'A to-do list tells us what needs doing. Who gets the next break?',
      'Show the same three afternoon tasks on a paper checklist and on the board.',
      'Point out where each version records the adult on duty and the next switch.',
      'Ask a second adult to read out the next handoff using each version.',
      'Try the handoff test with your afternoon list.',
    ],
  },
  'Screw Identification Card': {
    audience: 'US hobby woodworkers sorting loose screws at a workbench or hardware store.',
    focus:
      'Film a close-up of the printed reference beside loose woodworking screws. Keep all markings legible.',
    demo: [
      'Here’s what to check before you take that loose screw to the hardware store.',
      'Set a loose cabinet screw on a light workbench beside the pocket card.',
      'Line up the head with its matching length guide and trace the scale.',
      'Show the matching drive symbol and thread example on the same card.',
      'Save these three checks for your next hardware run.',
    ],
    problem: [
      'The label fell off the drawer. Which screws belong in it?',
      'Tip a few mixed furniture screws onto a tray beside the empty drawer.',
      'Match the head profiles and thread patterns to the printed examples.',
      'Sort the matches into labeled piles and keep any uncertain ones separate.',
      'Which detail do you check first when sorting screws?',
    ],
    compare: [
      'A ruler and a pocket card meet the same two cabinet screws.',
      'Place two screws with different heads next to a plain ruler.',
      'Repeat the overhead shot with the card and point out each measurement guide.',
      'Show which details you could identify with each tool, including any you still need to verify.',
      'Which would you carry to the lumber aisle?',
    ],
  },
  'Project Pause Trays': {
    audience: 'US crafters who share a dining table with family or roommates.',
    focus: 'Show a real craft in progress, the cleanup and the exact place to start again.',
    demo: [
      'Dinner’s ready. How do you put away half a bracelet?',
      'Film an unfinished bracelet with beads laid out in color order on a tray.',
      'Move the dividers, add a card with the next bead color and close the lid.',
      'Stack the trays, then reopen the bracelet tray and follow the note.',
      'Save this setup for your next interrupted project.',
    ],
    problem: [
      'Does your dining table turn into a craft supply pile every night?',
      'Slide a dinner plate into frame beside thread, pattern pieces and buttons.',
      'Give each unfinished project its own tray and write one next step on each card.',
      'Set the table, then open just the tray you want to work on after dinner.',
      'Which unfinished project would go in your first tray?',
    ],
    compare: [
      'One craft box or three project trays? Let’s pack up the same supplies twice.',
      'Lay out three small projects and photograph the arrangement overhead.',
      'Pack a regular box, reset using the photo, then pack the divided trays.',
      'Pull out the same project from both setups and show exactly what you have to move.',
      'Which setup fits your craft table?',
    ],
  },
  'Shared Finish Run Planner': {
    audience: 'US running club organizers planning social runs for mixed pace groups.',
    focus: 'Use a sample out-and-back route with labeled pace groups and planned return times.',
    demo: [
      'How would you plan one 30-minute run for three different paces?',
      'Enter a half-hour session and three sample mile paces in the planner.',
      'Trace each group’s proposed turnaround point on the route preview.',
      'Show the planned return time next to each pace and circle the shared meetup spot.',
      'Save this route idea for your next club run.',
    ],
    problem: [
      'The first group is ordering coffee. The last group is still a mile out.',
      'Use two moving markers on a sample map to illustrate a staggered finish.',
      'Choose a common return time and enter both groups’ usual paces.',
      'Reveal the two proposed turnaround points and where everyone plans to meet.',
      'What time does your club want to meet back up?',
    ],
    compare: [
      'Three miles each or 30 minutes each? Here’s how the meetup plan changes.',
      'Write two sample mile paces above a shared three-mile course.',
      'Display the estimated finish times, then plan a 30-minute session at those same paces.',
      'Compare estimated distances and return times with both plans on screen.',
      'Which plan would your club pick for a social run?',
    ],
  },
  'Packed Jacket Measurements': {
    audience: 'US apparel retailers selling travel jackets online to carry-on shoppers.',
    focus: 'Show a packed-size photo service using the same jacket size, camera angle and fold throughout.',
    demo: [
      'What would this jacket look like folded into a carry-on?',
      'Show the jacket on a hanger, then zoom in on the sample size label.',
      'Fold it on camera and measure the length, width and height beside a visible scale.',
      'Reveal a sample listing with the packed photo and measurements next to the size.',
      'Save this shot list for your next outerwear shoot.',
    ],
    problem: [
      'A shopper asks how much room the jacket takes up. Which photo answers that?',
      'Put a sample shopper question over front and back photos of one jacket.',
      'Show the measurement service arranging a folded sample beside a ruler.',
      'Zoom in on the resulting size-specific photo and the dimensions a shopper can check.',
      'Which jacket would you measure first?',
    ],
    compare: [
      'Two jackets, same labeled size. How much room does each take when packed?',
      'Hang both jackets side by side and show the size tags.',
      'Fold both the same way and photograph each on the same measuring surface.',
      'Place the packed-size sheets side by side and read out the actual dimensions.',
      'Would you add this comparison to your product pages?',
    ],
  },
  'Beverage Shelf Counter': {
    audience: 'US office managers who restock drinks in a shared break room.',
    focus:
      'Use one staged fridge shelf. Show the manual check between taking the photo and making a restock list.',
    demo: [
      'Can you build a restock list from one photo of the office fridge?',
      'Photograph a row of cans with two empty spaces, keeping personal items out of frame.',
      'Overlay the shelf grid and tap each slot to confirm what is missing.',
      'Hold the generated list beside the real shelf and check the quantities.',
      'Try counting one shelf before your next supply order.',
    ],
    problem: [
      'That row looks full until you move the front can.',
      'Film the shelf straight on, then reveal an empty spot behind a can.',
      'Show the photo grid and manually correct the hidden spot.',
      'Check the revised list against the shelf before placing any order.',
      'Which part of your fridge is hardest to count?',
    ],
    compare: [
      'Clipboard or photo grid? Let’s count the same drink shelf twice.',
      'Count one staged shelf on paper and keep the items in place.',
      'Photograph the same shelf and confirm the missing positions in the app.',
      'Show both totals beside the shelf and include any corrections each method needed.',
      'Which method would you use on restock day?',
    ],
  },
  'Rebloom Care Tags': {
    audience: 'US independent garden centers selling seasonal flowering houseplants.',
    focus:
      'Feature species-specific calendar tags and an observation log. Show the printed tool without promising blooms.',
    demo: [
      'What goes home with a flowering plant after checkout?',
      'Frame a potted orchid and a matching care tag on a nursery counter.',
      'Flip to the calendar and point to the space for the next observation.',
      'Record one visible detail and show where the customer can find the tag later.',
      'Save this display idea for your garden center.',
    ],
    problem: [
      'A customer calls after the last flower drops. Where did the care notes go?',
      'Stage a paper care sheet disappearing under a pile of shopping receipts.',
      'Match a plant with its species tag and show the calendar on the reverse.',
      'Place the tag by the pot and mark the date of the last visible flower.',
      'What do shoppers ask you after the first bloom?',
    ],
    compare: [
      'An orchid and a holiday cactus leave the shop. Which calendar goes with which?',
      'Set the two pots and their printed tags side by side.',
      'Match each species label to its calendar and zoom in on one difference.',
      'Show the blank observation boxes on each tag and where each tag sits by its pot.',
      'Which two species would you label first?',
    ],
  },
  'Promotion Summary Audit': {
    audience: 'US ecommerce teams checking promotional emails before launch.',
    focus:
      'Use a fictional promotion and clearly labeled AI summaries. Show what a reviewer checks and how to retest.',
    demo: [
      'Does the minimum spend survive when AI summarizes your sale email?',
      'Highlight a sample discount, order minimum and deadline in a mock email.',
      'Place an actual test summary beside it and check each condition against the original.',
      'Show the reviewer’s notes and a revised line ready for another test.',
      'Save these three checks for your next promo.',
    ],
    problem: [
      'What if a shopper sees “free shipping” and misses the order minimum?',
      'Show a clearly labeled example summary with a missing condition.',
      'Zoom in on the original minimum and flag it on the audit sheet.',
      'Put the minimum next to the offer in a revised draft and show the next test step.',
      'Which condition would you want checked first?',
    ],
    compare: [
      'Same offer, two email layouts. Which details make it into each AI summary?',
      'Show the same sample promotion with its deadline in two different places.',
      'Run both versions through the same summarizer with matching settings.',
      'Compare the actual outputs in a checklist and include any ties or missing terms.',
      'Try both layouts before your next sale.',
    ],
  },
  'Open Jar Dinner Planner': {
    audience: 'US home cooks planning weeknight meals around ingredients already in the fridge.',
    focus: 'Use one jar of marinara to show how portion size changes the dinner ideas and shopping list.',
    demo: [
      'Half a jar of marinara, two people and one dinner to figure out.',
      'Set a half-full jar by a measuring cup and show how much sauce is left.',
      'Enter the measured amount and two servings in the dinner planner.',
      'Show the two suggested dinners and open the shopping list for your pick.',
      'What ingredient should go into the planner next?',
    ],
    problem: [
      'Ever buy a whole jar of sauce for one spoonful?',
      'Put the open jar next to a meal plan with tomorrow’s dinner still blank.',
      'Enter the remaining amount, the ingredient and how many people are eating.',
      'Choose one suggestion and cross off the ingredients already in your kitchen.',
      'Save this for the next time you open a jar.',
    ],
    compare: [
      'One open jar, two dinner options. Which needs fewer groceries?',
      'Enter the same marinara amount and serving count for both dinner ideas.',
      'Show both ingredient lists beside the pantry items you already have.',
      'Count the missing ingredients for each option and reveal your pick.',
      'Which dinner would you make tonight?',
    ],
  },
}

const labels: Record<Angle, string> = {
  demo: 'Walkthrough',
  problem: 'Everyday problem',
  compare: 'Side by side',
}

const sectorAudience: Record<string, string> = {
  Mascotas: 'US pet owners looking for practical ways to manage everyday pet care.',
  Hogar: 'US households looking for practical ideas for shared living spaces.',
  Crianza: 'US parents and caregivers managing a busy family schedule.',
  Cocina: 'US home cooks planning meals for busy weekdays.',
  Viajes: 'US travelers planning their next trip.',
  Deportes: 'US recreational athletes and local sports groups.',
  Tecnología: 'US shoppers comparing everyday technology for home or work.',
  'Pequeños negocios': 'US small business owners comparing ways to run their day-to-day operations.',
  Jardinería: 'US gardeners and independent garden shops.',
  Movilidad: 'US commuters planning their everyday trips.',
  Hobbies: 'US hobbyists looking for tools for their next project.',
  Belleza: 'US shoppers comparing products for their daily beauty routine.',
  'Comercio electrónico': 'US online store owners and ecommerce teams.',
  Bricolaje: 'US DIY enthusiasts planning hands-on projects at home.',
}

const clip = (value: string, limit: number) => {
  const line = value.replace(/\s+/g, ' ').trim()
  if (line.length <= limit) return line
  const cut = line.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, '')
  const boundary = cut.lastIndexOf(' ')
  return (boundary > limit * 0.6 ? cut.slice(0, boundary) : cut).trimEnd() + '…'
}

function fallback(o: Opportunity, name: string): Concept {
  const steps = {
    Producto: [
      'Set the product beside the items you normally use.',
      'Show one physical detail up close and put it to use.',
    ],
    Servicio: [
      'Show a sample request with fictional details.',
      'Walk through one part of the service and reveal a sample deliverable.',
    ],
    Software: [
      'Open a sample workspace with fictional data.',
      'Record a single action and zoom in on the result on screen.',
    ],
  }[o.kind]
  const audience = Object.hasOwn(sectorAudience, o.sector)
    ? sectorAudience[o.sector]
    : 'US shoppers deciding whether ' + name + ' fits their routine.'
  return {
    audience,
    focus: 'Label prototypes and sample data. Only show results you can verify.',
    demo: [
      clip(o.hook, 130) || 'How does ' + name + ' work in practice?',
      steps[0],
      'Introduce ' + name + ' and show exactly where to start.',
      steps[1],
      'What would you like to see demonstrated next?',
    ],
    problem: [
      'What would make you try ' + name + ' in the first place?',
      'Show a real moment when the current approach gets awkward.',
      'Introduce ' + name + ' at that exact point. ' + steps[0],
      steps[1] + ' Mention one thing you still have to do yourself.',
      'Which part of that routine gives you the most trouble?',
    ],
    compare: [
      'How does ' + name + ' compare with the way you do this today?',
      'Start with a single task and show your current approach from start to finish.',
      'Repeat the task with ' + name + '. ' + steps[1],
      'Place both outcomes side by side and point out one tradeoff you can see.',
      'Which approach would fit your day?',
    ],
  }
}

export function suggestBrief(o: Opportunity, angle: Angle): Brief {
  const product = clip(o.en, 54) || 'New concept'
  const concept = Object.hasOwn(concepts, product) ? concepts[product] : fallback(o, product)
  const [hook, first, second, third, cta] = concept[angle]
  const lead = {
    demo: 'Show ' + product + ' in use.',
    problem: 'Open on the problem ' + product + ' addresses.',
    compare: 'Compare ' + product + ' with the usual approach.',
  }[angle]
  return {
    name: clip(product + ' · US · ' + labels[angle], 80),
    audience: clip(concept.audience, 110),
    hook,
    shots: [first, second, third],
    cta,
    description: clip(lead + ' ' + concept.focus, 250),
  }
}
