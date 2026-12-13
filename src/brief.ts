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
  'Build Your Own Animal Tail': {
    audience:
      'US parents and party hosts in Orlando planning a hands-on activity for a dinosaur birthday party.',
    focus:
      'Use an adult demonstrator and child-sized props. Show the actual kit contents and identify any extra supplies.',
    demo: [
      'This flat piece of cardboard is about to become a dinosaur tail.',
      'Lay out one guest’s kit at a place setting and line up the cardboard pieces by size.',
      'Show the folds and joins up close, then add a row of colorful back plates.',
      'Attach the finished tail to a costume on a hanger and turn it for a full side view.',
      'Tap to see what comes in each party kit.',
    ],
    problem: [
      'What can guests make at the party and take home afterward?',
      'Set an empty party favor bag beside one undecorated tail kit.',
      'Decorate the pieces with two colors and show an adult completing the assembly.',
      'Replace the favor bag with the finished costume piece at the same place setting.',
      'Save this activity for the next birthday you host.',
    ],
    compare: [
      'Can two identical kits turn into completely different dinosaurs?',
      'Put two matching sets of cardboard pieces on opposite sides of a table.',
      'Give one tail bold stripes and the other a pattern of bright spots.',
      'Show the assembled tails together and point out how the patterns change along the folds.',
      'Would your party table pick stripes or spots?',
    ],
  },
  'Leather Starter Kit': {
    audience: 'US beginners in Austin looking for a weekend craft project they can carry afterward.',
    focus:
      'Film the actual pre-cut pieces and the supplied guide. Disclose any extra materials and any steps you skip on camera.',
    demo: [
      'This pile of leather pieces turns into a little bag.',
      'Fan out the pre-cut panels, strap and hardware beside the project guide.',
      'Follow the guide and film one seam from the first stitch to the finished edge.',
      'Lift the assembled bag by the strap and turn it so viewers can trace that same seam.',
      'Tap to see the kit contents before choosing your first project.',
    ],
    problem: [
      'I want to try leatherwork. Which tools do I actually need?',
      'Clear a work surface and unpack the kit one piece at a time.',
      'Match the tools to the guide and identify anything you had to supply yourself.',
      'Show the finished bag beside the tools you used and name the step that took the most practice.',
      'Save this checklist for your first leather project.',
    ],
    compare: [
      'What would you keep for a second leather project?',
      'Lay out the full starter kit in an overhead shot.',
      'Separate the reusable tools from the pieces that become part of the bag.',
      'Place the finished bag beside the tools and show which materials you would need again.',
      'Would you want the next project with or without another set of tools?',
    ],
  },
  'Neighborhood Recipe Cards': {
    audience: 'US home cooks in New Orleans who shop at neighborhood markets and follow local chefs.',
    focus:
      'Use an approved original recipe. Get permission for market footage and credit participating cooks as agreed.',
    demo: [
      'I’m taking one recipe card from the market to my dinner table.',
      'Pull a card from the box and frame the dish illustration beside its ingredient list.',
      'Match three items from the list to their real counterparts at a participating market.',
      'Cut to the finished dish beside the card and show the local shopping note that helped.',
      'Tap to explore the recipes in this neighborhood box.',
    ],
    problem: [
      'I bought a beautiful bunch of greens. What am I making tonight?',
      'Place the greens on a counter and flip through the cards for a matching recipe.',
      'Lay out the rest of the ingredients, pointing out what was already in the pantry.',
      'Show the plated meal and any ingredients you still had to buy.',
      'Which local ingredient should the next card feature?',
    ],
    compare: [
      'One market basket, two dinner ideas. Which one would you cook?',
      'Select two recipe cards that use at least one ingredient in common.',
      'Arrange the shared ingredients in the middle and the extras beside each card.',
      'Compare both shopping lists and choose the dish that fits tonight’s plans.',
      'Save the idea that matches what you already have at home.',
    ],
  },
  'A Local Food Atlas': {
    audience: 'US visitors and Queens residents who enjoy discovering neighborhood food shops on foot.',
    focus:
      'Use a real sample route and original photography. Confirm shop hours and filming permission before the walk.',
    demo: [
      'Can a cookbook plan my Saturday in Queens?',
      'Open the atlas to one neighborhood route and trace the first stop with a finger.',
      'Match a point on the printed map to a participating shop and pick up one ingredient.',
      'Return to the kitchen and set the ingredient beside the recipe it belongs to.',
      'Tap to preview the route and its shopping list.',
    ],
    problem: [
      'I saved a dozen food spots. Which ones belong on the same walk?',
      'Place a handful of your own handwritten shop names next to the atlas.',
      'Locate the stops that appear on one route and mark their order with removable tabs.',
      'Show a short sequence of the walk and flag any stop you saved for another day.',
      'Save this planning idea for your next afternoon in Queens.',
    ],
    compare: [
      'Would you pick the neighborhood first or the meal?',
      'Start at the map and turn to a recipe linked to one shop on that route.',
      'Start again at a favorite dish and use its notes to find a different stop.',
      'Show the two open spreads side by side and point out where each trip begins.',
      'Choose the route you would give a visiting friend.',
    ],
  },
  'Space-Saving Prep Board': {
    audience: 'US apartment cooks in New York who bake on small counters and store equipment vertically.',
    focus:
      'Use the real metal board on a stable counter. Show the storage slot clearly and limit size claims to the sample.',
    demo: [
      'My pastry board lives in the same slot as my baking sheets.',
      'Open the kitchen cabinet and slide the metal board out from beside a sheet pan.',
      'Show the board on a clear counter as you roll out a small piece of dough.',
      'Cut to the clean, dry board going back into the same slot, then close the cabinet.',
      'Tap to check the dimensions against your storage space.',
    ],
    problem: [
      'Where do you put a prep board when the counter doubles as a desk?',
      'Show the empty work area and set the board down beside a bowl of dough.',
      'Film the short prep session, then cut to the clean board ready for storage.',
      'Slide it upright beside the baking sheets and return a notebook to the counter.',
      'Save this storage idea for a small kitchen.',
    ],
    compare: [
      'Which board fits next to my sheet pans?',
      'Stand your usual board and the metal sample side by side to show their profiles.',
      'Measure the available slot and try each board separately in the same cabinet.',
      'Show whether the door closes in each case and report only what happened in this kitchen.',
      'Measure your cabinet before choosing a board.',
    ],
  },
  'Pocket Leather Wallet': {
    audience: 'US shoppers in Miami who carry small handbags and still need a place for cards and change.',
    focus:
      'Use blank sample cards and loose coins. Show the actual pocket layout without exposing personal information.',
    demo: [
      'Here’s what I can carry in this palm-sized wallet.',
      'Open the wallet in one hand and show the coin pocket beside the card slots.',
      'Add blank cards and a few coins, then close the wallet in one continuous take.',
      'Slip it into a small handbag and show the space left beside it.',
      'Tap for a closer look at the pocket layout.',
    ],
    problem: [
      'I can hear coins in this bag, but I can never find them.',
      'Tip the contents of a small handbag onto a clean table.',
      'Gather the coins into the wallet pocket and return the wallet to the bag.',
      'Stage a checkout with a friend and show how you reach the change.',
      'What else do you always carry in a small bag?',
    ],
    compare: [
      'Same cards, same coins, two wallets. Which one fits my evening bag?',
      'Show the compact wallet and your everyday wallet open beside the same contents.',
      'Load each one in turn and show the closed profile at table height.',
      'Try each in the evening bag and show whether its clasp closes.',
      'Save this fit test for your next bag purchase.',
    ],
  },
  'Trail Coffee Set': {
    audience: 'US day hikers near Denver who enjoy pour-over coffee at scenic stops.',
    focus:
      'Film on a stable picnic table. Distinguish included equipment from the water, coffee and accessories you bring.',
    demo: [
      'Here’s what comes out of my pack for a trailside pour-over.',
      'Unpack the reusable metal filter and cup on a picnic table with the trail in the background.',
      'Show how the filter sits over the cup and capture the first drops of coffee.',
      'Lift the filter away and cut to the packed set beside the finished drink.',
      'Tap to see what is included in the portable set.',
    ],
    problem: [
      'My favorite coffee setup takes up half the picnic table.',
      'Arrange your usual brewing gear on a table and film it from directly above.',
      'Clear the table and lay out only what you used for the portable pour-over.',
      'Show what goes back into the pack, including your container for used grounds.',
      'Save this packing list for your next morning hike.',
    ],
    compare: [
      'Would you pack a paper filter or a reusable metal one?',
      'Set the two filter options side by side with the same cup.',
      'Film a separate brew with each setup, using the same coffee and water amounts.',
      'Show the cleanup for each and name one tradeoff you noticed along the way.',
      'Pick the setup you would take on a day hike.',
    ],
  },
  'Pocket Umbrella & Case': {
    audience:
      'US transit riders in Seattle who carry a compact umbrella between walks, trains and indoor stops.',
    focus:
      'Use the actual folding umbrella and case. Demonstrate storage without making waterproofing or UV protection claims.',
    demo: [
      'Watch how this umbrella goes from open to packed at the station.',
      'Film the open canopy outside, away from other pedestrians.',
      'Close and fold the umbrella in one continuous shot, then slide it into its case.',
      'Show the closed case beside a commuter bag and try it in the side pocket.',
      'Tap to compare the folded size with your bag.',
    ],
    problem: [
      'The rain stopped. Now I have a damp umbrella in one hand and a train to catch.',
      'Stop under cover and frame the damp canopy beside the open case.',
      'Fold the umbrella and show how you carry it in the case during the next leg of the trip.',
      'At your destination, open the case and show the condition of the lining before drying the umbrella.',
      'Save this routine for your next rainy commute.',
    ],
    compare: [
      'How much room does the umbrella case add?',
      'Measure the folded umbrella on its own against a ruler.',
      'Repeat with the case closed and show both measurements together.',
      'Test both options in the same exterior pocket and show how easy each is to retrieve.',
      'Would you carry the case on your daily commute?',
    ],
  },
  'Concert Bag & Photo Insert': {
    audience:
      'US concertgoers in Los Angeles who collect photo cards and plan a different outfit for each show.',
    focus:
      'Use your own photos or illustrations. Keep tickets and personal details out of frame. Bag policies vary by venue.',
    demo: [
      'Same clear bag, two shows. Watch the front change.',
      'Hold the bag against your first outfit and tilt it toward the camera so all four photo cards are visible.',
      'Film one continuous overhead shot as you slide out the insert, swap the cards and put it back.',
      'Match the opening pose in a second outfit. Cut between the two looks and end on a close-up of the new cards.',
      'Tap to see the insert. Check your venue’s bag policy before the show.',
    ],
    problem: [
      'My favorite photo card keeps slipping behind my keys.',
      'Place a card loose inside the clear bag, add keys and show what happens when you pick it up.',
      'Move the same card into the front insert and add three original illustrations around it.',
      'Lift the bag by its handles and show exactly which cards are visible with the keys inside.',
      'Which four cards would you take to your next show?',
    ],
    compare: [
      'Four matching cards or four different memories?',
      'Fill the insert with four original photos in one color palette and film it against a plain jacket.',
      'Swap in four photos from different outings, keeping the bag, jacket and framing the same.',
      'Show both arrangements side by side, then hold up the one you would wear tonight.',
      'Save your favorite layout for your next concert outfit.',
    ],
  },
  'Second Life Candle': {
    audience: 'US gift shoppers in Portland who collect handmade ceramics and keep small plants at home.',
    focus:
      'Use an unlit candle and a clean, empty vessel of the same design. Show a removable nursery pot inside the ceramic piece.',
    demo: [
      'A candle today. A tiny windowsill garden later.',
      'Turn the unlit candle in your hands to show the glaze and the shape of the rim.',
      'Match cut to an empty, clean vessel in the same position and lower a small potted plant inside.',
      'Place the ceramic planter on a windowsill and lift the inner pot briefly to show how it fits.',
      'Tap to see the ceramic design and check the opening against your plant pot.',
    ],
    problem: [
      'I keep beautiful candle jars. Here’s a job for this one.',
      'Show a shelf of clean, empty vessels beside a plant in a plain nursery pot.',
      'Measure the opening of the ceramic vessel and the widest point of the nursery pot.',
      'Nest the smaller pot inside and show the finished arrangement on a narrow shelf.',
      'Save this idea for the next candle vessel you keep.',
    ],
    compare: [
      'Which plant would you pair with this glaze?',
      'Set a clean, empty candle vessel in daylight and frame it at shelf height.',
      'Try a trailing plant, then a compact succulent, each in its own removable pot.',
      'Compare both silhouettes against the same wall and show the ceramic pattern up close.',
      'Pick the pairing you would give as a housewarming gift.',
    ],
  },
  'Sunset Graphic Tee': {
    audience: 'US shoppers who wear relaxed graphic tees and collect national park souvenirs.',
    focus: 'Film the same charcoal tee from both sides in daylight. Keep the mountain graphic in frame.',
    demo: [
      'Wait till you see the back of this tee.',
      'Start facing the camera in the charcoal tee and faded jeans.',
      'Turn on the beat to reveal the mountain and terracotta sun.',
      'Move in on the print, then step back to show where the hem lands.',
      'Tap for a closer look at the sunset print.',
    ],
    problem: [
      'How do you show off a back print when you wear a backpack?',
      'Film the pack covering the design on a walk to class.',
      'Swap the pack for a small bag worn at your side.',
      'Film the walk again so viewers can see the full mountain range.',
      'Which bag would you wear with this tee?',
    ],
    compare: [
      'One sunset tee, two ways to style the hem.',
      'Lock the camera at waist height and let the tee hang loose.',
      'Tuck just the front into the same pair of jeans.',
      'Put both looks side by side, including a view of the print from behind.',
      'Save the look you’d wear this weekend.',
    ],
  },
  'Croissant Dad Hat': {
    audience: 'US café regulars who collect embroidered hats and love small food illustrations.',
    focus: 'Use daylight for the cream stitches. Keep bakery staff and other customers out of the shot.',
    demo: [
      'Can you guess my bakery order from my hat?',
      'Open on the tiny embroidered croissant above the green brim.',
      'Match the curve of the embroidery to a fresh croissant coming out of a paper bag.',
      'Show both together as you walk away from the bakery.',
      'Tap to see the stitching up close.',
    ],
    problem: [
      'My coffee run outfit is missing one little detail.',
      'Film a plain tee and jeans in a mirror by the door.',
      'Pick up the cap, adjust the back strap and put it on.',
      'Cut to the full look outside, then tilt down to the croissant.',
      'What pastry would you put on a cap?',
    ],
    compare: [
      'How close do you have to get to spot the croissant?',
      'Frame the green hat from across a café table.',
      'Move the camera to arm’s length without using digital zoom.',
      'End on the embroidery beside a real pastry for scale.',
      'Send this to your Saturday bakery buddy.',
    ],
  },
  'Market Tomato Tote': {
    audience: 'US farmers market shoppers who bring reusable bags and enjoy illustrated kitchen goods.',
    focus: 'Use real produce and keep the tomatoes on the tote visible. Show only what fits in the sample.',
    demo: [
      'Can I match my entire lunch to this tote?',
      'Hold up the printed tomatoes beside a basket of ripe ones.',
      'Pack a loaf, a bunch of basil and a small carton of tomatoes.',
      'Unpack at home and cut to a tomato sandwich beside the illustration.',
      'Tap to take the tomato tote on your next market run.',
    ],
    problem: [
      'My market tomatoes always end up under the groceries.',
      'Set out a heavy jar, bread and a carton of tomatoes.',
      'Place the jar at the base of the tote and add the bread.',
      'Show the carton going in last and coming out first at home.',
      'Save this packing order for Saturday.',
    ],
    compare: [
      'What fits on market day versus library day?',
      'Lay out the same empty tote on a kitchen table.',
      'Pack a few groceries, empty the bag, then try two books and a notebook.',
      'Show the actual contents of each trip in a split screen.',
      'Would you take this tote to the market or the library?',
    ],
  },
  'Cherry Stripe Pouch': {
    audience: 'US travelers and commuters who carry small beauty essentials in a larger bag.',
    focus:
      'Use one zip pouch throughout. Show the interior of the physical sample and avoid capacity claims.',
    demo: [
      'Let’s see what actually fits in this little striped pouch.',
      'Set the open pouch next to lip balm, a compact, a mini brush and a hair tie.',
      'Pack each item on camera and leave anything that does not fit on the counter.',
      'Zip the pouch and turn it so viewers can see the wide base.',
      'Tap for a closer look at the red and pink stripes.',
    ],
    problem: [
      'Where did that lip balm go this time?',
      'Film a hand searching the bottom of a roomy tote.',
      'Group the loose essentials in the cherry striped pouch.',
      'Reach for the stripes inside the tote and take out the balm.',
      'What’s the one thing you always lose in your bag?',
    ],
    compare: [
      'One pouch for makeup or one for cables?',
      'Open the pouch on a clean countertop beside two groups of items.',
      'Try a compact and brushes, then empty it and pack your charging kit.',
      'Show the zipper closing on each load and point out any items left out.',
      'Save the version you’d pack first.',
    ],
  },
  'Coast Weekender': {
    audience: 'US travelers packing light for weekends at the beach or a short train ride away.',
    focus: 'Pack the striped sample on camera. Show actual capacity and avoid airline size claims.',
    demo: [
      'Can I pack for two nights in this striped weekender?',
      'Lay out two changes of clothes, pajamas, a book and toiletries.',
      'Pack through the wide opening in one continuous overhead shot.',
      'Lift the rope handles and show the full bag along with anything left behind.',
      'Tap to see the bag before planning your next weekend.',
    ],
    problem: [
      'I packed my train book at the bottom again.',
      'Show a book disappearing under a stack of folded clothes.',
      'Repack the same items with the book flat on top.',
      'Sit on a bench and pull out the book through the wide opening.',
      'Save this for your next Friday departure.',
    ],
    compare: [
      'Rolled or folded for a two-night trip?',
      'Choose two tops and a pair of pants and show the empty weekender.',
      'Film the same clothes folded, then rolled, from the same angle.',
      'Compare the space left at the top and show where the wash bag fits.',
      'Which packing method should I try next?',
    ],
  },
  'Picnic Dog Bandana': {
    audience: 'US dog owners who plan park outings and take portraits of their pets.',
    focus:
      'Use a supervised, comfortable dog and a correctly sized sample. Stop if the dog shows discomfort.',
    demo: [
      'Who wore the picnic checks best?',
      'Start with yellow checks on a blanket and pan to the matching bandana.',
      'Film the dog wearing a fitted sample beside the blanket in daylight.',
      'Cut to a portrait that shows the yellow pattern against the dog’s coat.',
      'Check your dog’s neck measurement before choosing a size.',
    ],
    problem: [
      'Which bandana size should I try for my dog?',
      'Show a soft measuring tape beside the flat bandana.',
      'Measure the neck gently with the owner present and compare with the actual size chart.',
      'Show the chosen fit only if it allows comfortable movement.',
      'Save the measurement for your next pet accessory order.',
    ],
    compare: [
      'Same pup, same park, two portrait backgrounds.',
      'Frame the yellow bandana against a green lawn.',
      'Take another portrait near a cream picnic blanket in the same light.',
      'Put the portraits together so viewers can compare how the checks stand out.',
      'Which portrait would you frame?',
    ],
  },
  'Lilac Steel Tumbler': {
    audience: 'US iced coffee fans who bring a favorite cup to their desk.',
    focus:
      'Film the lilac finish and clear lid. Leave out extra accessories and untested temperature claims.',
    demo: [
      'My desk needed one splash of lilac.',
      'Start with an empty spot beside a keyboard and a notebook.',
      'Pour iced coffee into the tumbler and press the clear lid into place.',
      'Show the drink from above, then pan out to the lilac cup on the desk.',
      'Tap to see the 20 oz tumbler up close.',
    ],
    problem: [
      'Is there any iced coffee left under all that ice?',
      'Frame the solid lilac side of the cup at eye level.',
      'Move directly overhead to show the ice through the clear lid.',
      'Lift the lid and show what was inside before the refill.',
      'What would you pour in next?',
    ],
    compare: [
      'Does lilac look the same by the window and under a desk lamp?',
      'Place the tumbler beside a white notebook in natural light.',
      'Move both under a warm lamp and keep the camera settings fixed.',
      'Compare the two shots side by side without a color filter.',
      'Save your favorite desk color pairing.',
    ],
  },
  'Cherry Crewneck': {
    audience: 'US shoppers who like classic sweatshirts with small embroidered details.',
    focus: 'Keep the left chest embroidery visible and show the actual gray sweatshirt in natural light.',
    demo: [
      'Two tiny cherries changed this whole gray outfit.',
      'Frame a close-up of the cherry stems and red stitches.',
      'Pull back until viewers can see the embroidery on the left chest.',
      'Finish with the full sweatshirt styled with jeans and red sneakers.',
      'Tap to zoom in on the cherry embroidery.',
    ],
    problem: [
      'How do you layer a jacket without hiding the cherries?',
      'Show a closed jacket covering the crewneck design.',
      'Open the jacket and shift the lapel so the red embroidery is visible.',
      'Step outside and show the layered outfit from the front.',
      'Which jacket would you pair with this gray crewneck?',
    ],
    compare: [
      'Red accents or all neutrals with the cherry crewneck?',
      'Wear the sweatshirt with light jeans and neutral shoes.',
      'Keep the jeans and swap in red sneakers to echo the cherries.',
      'Cut between the outfits with the camera in the same spot.',
      'Pick the look you’d wear to brunch.',
    ],
  },
  'Pace Belt Bag': {
    audience: 'US walkers and recreational runners who wear shorts without useful pockets.',
    focus: 'Test a real phone with its case. Report fit on that device only and avoid performance promises.',
    demo: [
      'Will my phone fit with the case still on?',
      'Place the phone beside the black belt bag with the screen off.',
      'Show the phone going into the pocket and try the zipper in one take.',
      'Report the actual fit and show the phone dimensions beside the bag.',
      'Check your phone and case dimensions before you choose.',
    ],
    problem: [
      'New shorts, zero pockets. Where do the keys go?',
      'Show the pocketless shorts and hold up a small set of keys.',
      'Zip the keys into the bag and adjust the strap around your waist.',
      'Walk a short loop and show how you reach the keys at the door.',
      'Tap to see the pocket and strap up close.',
    ],
    compare: [
      'Carrying a phone in hand or at the waist on the same walk?',
      'Walk past the camera holding a phone with the screen off.',
      'Repeat with the same phone inside the fitted belt bag.',
      'Compare access at a stop and mention how each option felt.',
      'How do you carry your phone on a walk?',
    ],
  },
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
