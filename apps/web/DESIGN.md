# Windscreen design

## The idea

A Grenadian bus is found by the coloured sticker at the top left of its windscreen. So the zone
colour is the only strong colour on screen. Each result is a plain row with a slab of the bus's
colour flush at its left edge, like the sticker, and the route code set on it. The home page is led
by the island itself: the real parish outlines, the three terminals, and pins that show where you
get on, change and get off.

The taxi is the product, so it leads: one ink panel above the bus rows in the same search, with the
three taxi types and a rider count that shows which fit. Buses are information and sit below as
plain rows, "Or take the bus". Taxi and bus are one flow, not two tabs.

The page is quiet on purpose: one type family, hairline rules, no cards, no shadows except the
suggestion list. If something is not a zone colour, it should be calm.

The mark is a windscreen with a round sticker in its top left corner and a wiper across the glass.
The sticker takes the colour of the zone the page is showing.

## Colour

| Name       | Value     | Use                                                               |
| ---------- | --------- | ----------------------------------------------------------------- |
| Sea salt   | `#F6F7F5` | Page                                                              |
| Deep water | `#0D2538` | Text, selected tab and day, map pins                              |
| Muted      | `#52636F` | Secondary text                                                    |
| Hairline   | `#D5DBDE` | Rules between rows                                                |
| Land       | `#E3E9E5` | Map land, the day switch                                          |
| Alert      | `#B3261E` | Errors                                                            |
| Zone       | from feed | Slabs, stop lines, pins. Colour and text colour from `routes.txt` |

## Type

One family, **Schibsted Grotesk**, for everything. Headlines are weight 650 and slightly tight;
route codes are 750 with tabular figures; fares use proportional figures so the decimal point does
not gap. Sentence case. Body text starts at 17px; inputs are 24px.

## The map

A Leaflet street map with OpenStreetMap tiles. Pick-up (a ring) and drop-off (a pin) are the
headline marks. Bus terminals are small quiet markers that open a note. A bus route is drawn in its
zone colour with an ink outline, only when the OpenStreetMap import has its road shape. A place with
no known position has no pin, and the page says so. Taxi distance is a straight line and is
labelled as one. See docs/adr/0009-openstreetmap-map.md for the data pipeline and tile policy.

## Layout

- Phones and tablets: a tab bar along the bottom (Taxi, Bus, Account). Laptops: the same tabs along
  the top.
- Front door (`/`): "How are you getting there?" and two large choices, Taxi (filled) and Bus
  (outlined), each going straight to its own page, plus one quiet link for drivers.
- Taxi (`/taxi`): "Where to?", the two place fields, and the street map beside them on wide screens
  (below them on a phone), then the Taxi panel, then recent and common trips. At the bottom, "Ride
  or drive with Windscreen": create a rider account, create a driver account, or sign in. No bus
  results and no bus terminals on this tab. One quiet link says "Taking the bus instead?" and
  carries the same trip to the Bus tab.
- Bus (`/bus`): "Which bus?", the same fields and map, now with the bus line and terminal markers,
  a Today / Sunday / Holiday fare switch, results and the zone stickers. A link offers a taxi for
  the same trip. `/bus/routes` lists every route and fare.
- Drivers (`/drivers`): the flat-fee ledger, the three taxi types, "How you get verified" (three steps,
  one button), and the quick vehicle check. `/drivers/verify` is the document flow: one section per
  document with a photo picker and the details to copy from it, per-document problems shown only
  after a photo is attached or a check is attempted (never red on an untouched form), and a sticky
  side panel with documents ready, one button, the result, and the dates each document runs out.
  Signed in, one button sends it for review: see docs/adr/0010-driver-verification.md.
- Account (`/account`): sign in or create an account; signed in, the name, the driver application and
  each document's status, and sign out. `/review` is the staff screen (administrators only).
- A route is drawn as a stop line in the zone colour with a fine ink outline, so pale colours
  (white, yellow, pink) still show. Down the page on a phone, across it on a wide screen.

## Rules we hold ourselves to

From the "20 fixes for AI-slop websites" checklist the owner shared. Where it applies here: no
gradients, glows or blobs; one-colour headlines; no badges, emoji or fake reviews; no hype words;
left-aligned, not centred; not Inter; 4px corners on every control and panel (round only where the
shape is meaningful: map markers and stop-line nodes); no tiny all-caps labels; no icon boxes; no
bounce; copy that is specific to Grenada; and one real visual, which is the street map.

## Motion

One scripted moment: result rows are pulled in from the left when you search, and map pins appear. Everything else
moves only in answer to a touch (opening a row, switching a tab). Reduced motion is respected.

## Accessibility and clarity

- Every zone colour pairs with the feed's text colour at AA contrast or better.
- Colour is never the only signal: each row carries the route code, zone number and sticker name.
- Tap targets are at least 44px; inputs are at least 16px so iOS does not zoom.
- Combobox, tabs and accordions follow the ARIA patterns and work by keyboard.
- Plain words: "Going to", "Starting from", "You get on", "You get off", "Share this trip".

## Not done yet

Pins and lines for the places and routes the import could not locate (see `data/osm/IMPORT.md`:
27 places and 19 routes, mostly Carriacou, Grand Anse Valley and small hamlets), taxi booking and
pricing, the ride screens, and a night theme.
