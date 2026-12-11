# Windscreen

Grenada's zone buses and zero-commission taxis in one search.

Type where you're going. Windscreen tells you which bus to flag, which zone it belongs to and
what it costs, next to taxi quotes that show every part of the fare. Taxi drivers pay a flat
service fee and keep the whole fare.

> Status: early development. The domain rules and the API are in place and tested. The rider
> screens, real taxi rates and payments are not built yet. See [Open decisions](#open-decisions).

## What's in v1

| Area     | What it does                                                                                                                                  |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Buses    | All 49 GTC routes in 12 zones (9 mainland, 3 Carriacou) and the 3 mainland terminals. Finds the bus and zone to flag from your location.      |
| Fares    | Official bus fares from 1 January 2027, plus the EC$1 Sunday and public-holiday surcharge.                                                    |
| Taxis    | Standard, XL and Deluxe tiers. Every quote lists base, per km and per minute. Commission is always zero.                                      |
| Booking  | Pets, splitting the fare between riders, booking for someone else, scheduled rides, hourly hire.                                              |
| Drivers  | Sign-up checks: plate matches the registration, insurance covers hire, owner's permission for rented cars. Make, model and year set the tier. |
| Planning | Bus only, taxi only, or a taxi to a terminal and a bus from there when no single bus fits.                                                    |

Later: parcel delivery, corporate accounts, the SGU shuttle tracker, offline maps.

There is no live bus tracking. Buses are matched to roads and place names, and a zone bus may
leave its route a little within its zone (for example along the Lance aux Épines main road).

## Repository layout

```
packages/domain   Business rules in plain TypeScript. No I/O, no framework. Most tests live here.
apps/api          HTTP API (Fastify). Auth, validation, persistence, audit log.
apps/web          Rider app (Next.js). Bus search, zones and fares, design reference.
data/gtfs         Bus network as a GTFS feed, with SOURCES.md explaining every gap.
docs/adr          Architecture decision records: why things are the way they are.
```

Dependencies point inwards: `web → api → domain`, and the web app also reads the bus network
through the domain directly. The domain never imports from the API, and
the API's HTTP layer never talks to the database directly. See
[ADR 0001](docs/adr/0001-monorepo-and-layers.md).

## Getting started

You need Node 22.18 or later (see `.nvmrc`) and, for the API, PostgreSQL 15 or later.

```sh
npm ci
npm run check        # format, lint, types, tests, bus data and dependency audit
```

Node runs the TypeScript directly, so there is no build step for the domain package or the API
([ADR 0002](docs/adr/0002-native-typescript-on-node.md)).

### Running the API

```sh
cp apps/api/.env.example apps/api/.env   # then fill in the values
npm run db:migrate --workspace @windscreen/api
npm run dev:api
```

The OpenAPI description is served at `/v1/openapi.json`. Health checks are at `/health/live`
and `/health/ready`.

### Running the web app

```sh
npm run dev:web
```

Bus search, and zones and fares, work from the GTFS feed alone, with no API or keys. The design
system is written up in [apps/web/DESIGN.md](apps/web/DESIGN.md) and shown at `/design`.

## Open decisions

These are deliberately left unset in code. Nothing is invented; unset values make the API say a
taxi tier is "not priced yet" instead of showing a made-up number.

| Decision                                                             | Where it goes                                                    |
| -------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Taxi base fare, per km, per minute, minimum and hourly rate per tier | `TAXI_PRICING_FILE` (see `apps/api/config/pricing.example.json`) |
| Pet fee                                                              | same file                                                        |
| Driver service fee (amount and period)                               | domain `DriverServiceFee`                                        |
| Payment provider                                                     | not started                                                      |
| Google Maps Platform key, quotas and budget alerts                   | `GOOGLE_MAPS_API_KEY`, Google Cloud console                      |
| Identity provider for sign-in                                        | `AUTH_ISSUER`, `AUTH_JWKS_URL`                                   |
| Tier policy (vehicle age, seats)                                     | `PROPOSED_TIER_POLICY` in the domain package                     |
| Booking policy (lead time, pet limit)                                | `DEFAULT_BOOKING_POLICY` in the domain package                   |
| Public-holiday calendar                                              | `publicHolidays` in `apps/api/src/container.ts`                  |
| Road shapes for each bus route                                       | `data/gtfs/shapes.txt` (import from OpenStreetMap)               |
| Zone 12 sticker colour, route 3 terminus, student fares              | `data/gtfs/SOURCES.md`                                           |

## Contributing and security

- [CONTRIBUTING.md](CONTRIBUTING.md): how to set up, the code standards and how to open a pull request.
- [SECURITY.md](SECURITY.md): how to report a vulnerability, the threat model and the controls.

## License

[MIT](LICENSE).
