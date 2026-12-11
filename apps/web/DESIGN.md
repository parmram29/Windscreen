# Windscreen design

How the web app looks and why. The live reference is the `/design` page (`npm run dev:web`,
then open `/design`).

## The idea

Riders in Grenada find their bus by the zone sticker at the top left of its windscreen (National
Bus Association; see `data/gtfs/SOURCES.md`). The app is built around that one object:

- The search panel is drawn as a windscreen, with a dark sun strip across the top and the sticker
  slot in the top left corner. Once a search finds buses, their stickers fill the slot.
- Every bus result leads with its sticker and route code, so the screen matches what the rider
  sees on the road.
- The nine zone colours, which come from the GTFS feed, are the only strong colours on screen.
  Everything else stays quiet so a sticker is never confused with interface chrome.

## Tokens

All tokens are in `src/app/globals.css` (Tailwind v4 `@theme`).

| Token     | Value     | Use                                                        |
| --------- | --------- | ---------------------------------------------------------- |
| `glass`   | `#f3f6f5` | Page background                                            |
| `tint`    | `#dce6e3` | Windscreen tint: the search panel                          |
| `line`    | `#b8c6c2` | Dividers and the sticker hairline (decoration only)        |
| `edge`    | `#6b7a76` | Field and button edges (3.5:1 on the tint, 4.5:1 on white) |
| `muted`   | `#4f5e5a` | Secondary text (6.3:1 on `glass`)                          |
| `asphalt` | `#1a2422` | Text and the focus ring                                    |
| `forest`  | `#0b3d2e` | Actions and the sun strip; the app's existing colour       |
| `alert`   | `#a8261c` | Safety and errors only                                     |

Zone colours are not tokens. They are read from `routes.txt` (`route_color`, `route_text_color`),
so a new or corrected zone needs a data change, not a design change. The hex values are this
project's rendering of the colour names, not official values.

## Type

One family, Archivo, used at two widths through its width axis:

- **Condensed, extra bold or black** (`condensed` utility, `wdth` 68): route codes, fares,
  headings, the PIN. These are read at a glance, often outdoors, and the narrow width fits long
  fares and codes on a phone.
- **Normal width, regular or semibold:** everything that is read rather than scanned.

The scale has a ratio of 1.25 from a 17px base (`text-sm` 13px up to `text-4xl` 51px). The base is
a little larger than the usual 16px because the app is used in bright sun and on the move.
Paragraphs are kept under about 60 characters wide.

## Components

| Component         | File                              | Notes                                                                             |
| ----------------- | --------------------------------- | --------------------------------------------------------------------------------- |
| `ZoneSticker`     | `components/zone-sticker.tsx`     | Zone colour, code, white die-cut edge, screen-reader label naming zone and colour |
| `WindscreenPanel` | `components/windscreen-panel.tsx` | The search panel and sticker slot                                                 |
| `SearchForm`      | `components/search-form.tsx`      | Plain GET form: works without JavaScript, results can be shared as a link         |
| `BusResults`      | `components/bus-results.tsx`      | Cheapest first, with the Sunday and 2027 fare notes                               |
| `TaxiPanel`       | `components/taxi-panel.tsx`       | States that booking opens once fares are set, rather than showing a made-up price |
| `RidePin`         | `components/ride-pin.tsx`         | The four digits the rider gives the driver                                        |
| `DriverCard`      | `components/driver-card.tsx`      | The plate is the largest thing on the card                                        |
| `Button`          | `components/button.tsx`           | Primary, quiet and danger; at least 48px tall                                     |

## Accessibility

- Text meets WCAG 2.2 AA contrast (4.5:1), and field and button edges meet the 3:1 rule for controls. Each sticker uses the text colour from the feed
  (black on gold, orange, green, yellow, white and pink; white on purple, red and blue).
- Colour is never the only signal: every sticker also carries its route code or zone number, and
  its accessible name says the zone and colour.
- Targets are at least 48px, above the WCAG 2.2 minimum of 24px.
- A skip link, visible focus ring, labelled fields and `prefers-reduced-motion` support.
- Search uses links and a GET form, so it works with JavaScript off and with the back button.

## References

No Figma file was used: this project has no Figma connection, so the design is written down here
and shown on `/design` instead. Patterns were checked against public practice, not copied:

- The zone sticker colours and their place on the windscreen: `data/gtfs/SOURCES.md`.
- The ride PIN wording follows the idea behind Uber's PIN verification: the rider gives the PIN,
  the driver can't start without it ([Uber safety](https://www.uber.com/ride/safety/)).
- Target size and contrast: [WCAG 2.2](https://www.w3.org/TR/WCAG22/).

## Not done yet

- A map. It needs Google Maps keys, which are an open decision.
- The booking, ride and sharing screens wired to the API. The PIN and driver card exist as
  components on `/design` only.
- A night theme. The app is light only for now, which suits daytime use outdoors.
