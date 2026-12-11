# Windscreen design

## The idea

A Grenadian bus is found by the coloured sticker at the top left of its windscreen. So the zone
colour is the only strong colour on screen. Each result is a plain row with a slab of the bus's
colour flush at its left edge, like the sticker, and the route code set on it. The home page is led
by the island itself: the real parish outlines, the three terminals, and pins that show where you
get on, change and get off.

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

`apps/web/scripts/build-island-map.ts` turns geoBoundaries ADM1 (CC BY 4.0) into SVG paths with
Douglas-Peucker simplification. Terminals are placed from their coordinates in the feed. Carriacou
and Petite Martinique are drawn moved close, and labelled as such. **No route lines are drawn**:
the feed has no road shapes, so a line would be invented. The only line is a dotted straight line
between two terminals, labelled with its straight-line distance and a note that the road is longer.

## Layout

- Phones and tablets: a tab bar along the bottom (Find a ride, Bus routes, For drivers). Laptops:
  the same tabs along the top.
- Find a ride: "Where to?", the two place fields, a Today / Sunday / Holiday switch, and the map
  beside them on wide screens. Results have Bus and Taxi tabs. Idle, the page shows recent trips,
  common trips and the twelve zone stickers.
- A route is drawn as a stop line in the zone colour with a fine ink outline, so pale colours
  (white, yellow, pink) still show. Down the page on a phone, across it on a wide screen.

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

Village-level map pins and route lines (the feed has no coordinates or shapes; an OpenStreetMap import is planned), taxi booking, and the ride screens. A night theme.
