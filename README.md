# Windscreen

Grenada's zone buses and zero-commission taxis in one search.

Type where you're going. Windscreen tells you which bus to flag, which zone it belongs to and
what it costs, next to taxi quotes that show every part of the fare. Taxi drivers pay a flat
service fee and keep the whole fare.

> Status: early development. The domain rules are in place and tested, and the rider and driver
> screens run on the real bus data. The HTTP API, accounts, taxi booking, real taxi rates and
> payments are **not built yet**. See [Open decisions](#open-decisions).

## What's in v1

| Area     | What it does                                                                                                                                                                                                                                                         |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Buses    | All 49 GTC routes in 12 zones (9 mainland, 3 Carriacou) and the 3 mainland terminals. Finds the bus and zone to flag from your location.                                                                                                                             |
| Fares    | Official bus fares from 1 January 2027, plus the EC$1 Sunday and public-holiday surcharge.                                                                                                                                                                           |
| Taxis    | Standard, XL and Deluxe tiers. Every quote lists base, per km and per minute. Commission is always zero.                                                                                                                                                             |
| Booking  | Pets, splitting the fare between riders, booking for someone else, scheduled rides, hourly hire.                                                                                                                                                                     |
| Drivers  | Document verification: every paper is checked automatically for dates, plates, names and hire cover, then a person decides; expiry suspends a driver by itself. Make, model and year set the tier. No public plate or insurance lookup exists in Grenada (ADR 0010). |
| Planning | Bus only, taxi only, or a taxi to a terminal and a bus from there when no single bus fits.                                                                                                                                                                           |

Later: parcel delivery, corporate accounts, the SGU shuttle tracker, offline maps.

There is no live bus tracking. Buses are matched to roads and place names, and a zone bus may
leave its route a little within its zone (for example along the Lance aux Épines main road).

## Repository layout

```
packages/domain   Business rules in plain TypeScript. No I/O, no framework. Most tests live here.
apps/api          HTTP API (Fastify). Planned; see open pull request #1.
apps/web          Rider and driver app (Next.js, installable PWA). Taxi home, bus search, routes and fares, driver verification.
data/gtfs         Bus network as a GTFS feed, with SOURCES.md explaining every gap.
docs/adr          Architecture decision records: why things are the way they are.
```

Dependencies point inwards: `web → api → domain`, and the web app also reads the bus network
through the domain directly. The domain never imports from the API, and
the API's HTTP layer never talks to the database directly. See
[ADR 0001](docs/adr/0001-monorepo-and-layers.md).

## Getting started

You need Node 22.18 or later (see `.nvmrc`).

```sh
npm ci
npm run check        # format, lint, types, tests, bus data and dependency audit
```

Node runs the TypeScript directly, so there is no build step for the domain package or the API
([ADR 0002](docs/adr/0002-native-typescript-on-node.md)).

### Running the web app

```sh
npm run dev:web
```

Bus search, and zones and fares, work from the GTFS feed alone, with no API or keys. The design
system is written up in [apps/web/DESIGN.md](apps/web/DESIGN.md) and shown at `/design`.

## Open decisions

These are deliberately left unset in code. Nothing is invented; unset values make the app say a
taxi tier is "not priced yet" instead of showing a made-up number.

| Decision                                                                          | Where it goes                                                  |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Taxi base fare, per km, per minute, minimum and hourly rate per tier              | domain `UNSET_PRICING`; a pricing file is planned with the API |
| Pet fee                                                                           | same file                                                      |
| Driver service fee (amount and period)                                            | domain `DriverServiceFee`                                      |
| Payment provider                                                                  | not started                                                    |
| Street tile server for production (the public OSM server is light-use only)       | `NEXT_PUBLIC_TILE_URL`, see docs/adr/0009                      |
| Identity provider for sign-in                                                     | planned with the API                                           |
| Tier policy (vehicle age, seats)                                                  | `PROPOSED_TIER_POLICY` in the domain package                   |
| Required driver documents, minimum days of life left, reminder days               | `DOCUMENT_RULES`, `PROPOSED_VERIFICATION_POLICY` (ADR 0010)    |
| A source check of plates and insurance with the IRD, police, Transport Commission | ask the authorities; none is public (ADR 0010)                 |
| Document storage, retention and data protection for driver papers                 | needs a decision before any upload exists (ADR 0010)           |
| Reviewer sign-in and screen                                                       | waits for the identity provider                                |
| Booking policy (lead time, pet limit)                                             | `DEFAULT_BOOKING_POLICY` in the domain package                 |
| Public-holiday calendar                                                           | rider ticks "Public holiday" by hand until a calendar is added |
| Road shapes and place positions                                                   | imported; rerun `npm run osm:fetch` then `npm run osm:build`   |
| Zone 12 sticker colour, route 3 terminus, student fares                           | `data/gtfs/SOURCES.md`                                         |

## Contributing and security

- [CONTRIBUTING.md](CONTRIBUTING.md): how to set up, the code standards and how to open a pull request.
- [SECURITY.md](SECURITY.md): how to report a vulnerability, the threat model and the controls.

## License

[MIT](LICENSE).
