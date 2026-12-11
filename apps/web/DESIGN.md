# Windscreen design

## The idea

A Grenadian bus is found by the coloured sticker at the top left of its windscreen. So colour is
the navigation, and the screen takes on the colour of the bus: each result is a full-width band in
its zone colour, with the route code set huge like van livery. Everything else is quiet.

The mark is a windscreen with a round sticker in its top left corner and a wiper across the glass.
The sticker takes the colour of the zone the page is showing.

## Colour

| Name       | Value     | Use                                                  |
| ---------- | --------- | ---------------------------------------------------- |
| Sea salt   | `#F6F7F5` | Page                                                 |
| Deep water | `#0D2538` | Text, rules, taxi bands, the selected tab            |
| Muted      | `#475A69` | Secondary text (6.7:1 on sea salt)                   |
| Alert      | `#B3261E` | Errors                                               |
| Zone       | from feed | Bands. Colour and text colour come from `routes.txt` |

The only saturated colours are the twelve zone colours. Taxis are not zones, so they use deep water.

## Type

- **Anybody** (variable width) for codes, fares and headlines: extra-wide and heavy for the livery
  look, narrow for sub-headings. Route code size shrinks with its length (1 to 4 characters).
- **Atkinson Hyperlegible** for reading. Designed for low vision, which suits a phone in the sun.
- Sentence case everywhere. Body text starts at 18px.

## Layout

- Phones and tablets: a tab bar along the bottom (Find a ride, Bus routes, For drivers), icon over
  label, 64px tall. Laptops: the same tabs along the top.
- Find a ride: a huge "Going to" field, an optional "Starting from" field, a three-way day tab
  (Today, Sunday, Holiday). Results have Bus and Taxi tabs. Idle, the page shows recent trips and
  the colour wall of all twelve zones.
- Bands run edge to edge. The route is drawn along the band (down it on a phone) in the band's own
  text colour so it works on every zone colour.

## Motion

One scripted moment: result bands are pulled in from the left when you search. Everything else
moves only in answer to a touch (opening a band, switching a tab). Reduced motion is respected.

## Accessibility and clarity

- Every zone colour pairs with the feed's text colour at AA contrast or better.
- Colour is never the only signal: each band carries the route code, zone number and sticker name.
- Tap targets are at least 44px; inputs are at least 18px so iOS does not zoom.
- Combobox, tabs and accordions follow the ARIA patterns and work by keyboard.
- Plain words: "Going to", "Starting from", "You get on", "You get off", "Share this trip".

## Not done yet

A map (needs keys and place coordinates), taxi booking, and the ride screens. A night theme.
