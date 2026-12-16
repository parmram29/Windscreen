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

- Windscreen is three apps that share one account: **Taxi**, **Bus** and **Drive**. Each has its own
  header ("Windscreen Taxi"), its own tabs and its own home; none shows another's content. On a phone the
  tabs run along the bottom, on a wide screen along the top. The front door (`/`) is only two large
  choices, Taxi (filled) and Bus (outlined), plus quiet links to Drive and the account.
- Taxi (`/taxi`): a map that fills the screen with a sheet beside it (wide) or below it (phone). Steps:
  "Where to?" (pick-up defaults to the phone's position; the drop-off searches any place, street or
  business, or "Choose on the map") then "Choose a ride" (Standard, XL, Deluxe with minutes away and the
  fare, or "Fare not set yet") with a sticky **Request** button, then the ride: looking for a driver,
  driver on the way (car, plate, PIN), on the way, arrived. Signed out, the button asks for an account and
  the plan survives the sign-in. Cars on the map are blurred to about 110 m.
- Bus (`/bus`): "Which bus?", the two place fields and the map with bus lines and terminals, a Today /
  Sunday / Holiday fare switch, results and the zone stickers. `/bus/routes` lists every route and fare.
- Drive (`/drive`): signed out, a short pitch and sign-up; unverified, a link to `/drive/verify` (the
  document flow, formerly `/drivers/verify`, which redirects); approved, **Go online**, ride requests with
  distance to pick-up and the fare, then arrive, PIN entry, complete. `/drivers` explains pay and the
  three vehicle types.
- Account (`/account`) and staff review (`/review`) share one plain header that links to the three apps.
- `/ride/<token>`: what a friend sees from "Share my trip": the car, its plate and where it is. No names.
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
