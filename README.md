# Windscreen

Grenada's zone buses and zero-commission taxis in one search.

Type where you're going. Windscreen tells you which bus to flag, which zone it belongs to and
what it costs, next to taxi quotes that show every part of the fare. Taxi drivers pay a flat
service fee and keep the whole fare.

> Status: early development. The domain rules are in place and tested, and the rider and driver
> screens run on the real bus data. The HTTP API, accounts, taxi booking, real taxi rates and
> payments are **not built yet**. See [Open decisions](#open-decisions).

## What's in v1

| Area     | What it does                                                                                                                                                                                                                                    |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Buses    | All 49 GTC routes in 12 zones (9 mainland, 3 Carriacou) and the 3 mainland terminals. Finds the bus and zone to flag from your location.                                                                                                        |
| Fares    | Official bus fares from 1 January 2027, plus the EC$1 Sunday and public-holiday surcharge.                                                                                                                                                      |
| Taxis    | Standard, XL and Deluxe tiers. Every quote lists base, per km and per minute. Commission is always zero.                                                                                                                                        |
| Booking  | Pets, splitting the fare between riders, booking for someone else, scheduled rides, hourly hire.                                                                                                                                                |
| Drivers  | Sign-up checks: plate matches the registration, insurance covers hire, owner's permission for rented cars. Make, model and year set the tier. A pre-screen compares dates, plates and names across every document before staff look (ADR 0010). |
| Vetting  | Staff check uploaded licence, registration, insurance, owner's letter and driver photo. Lapsed documents suspend a driver automatically.                                                                                                        |
| Rides    | Request, accept, arrive, start with the rider's 4-digit PIN, complete or cancel. Live location during the ride only; share the trip with up to three people.                                                                                    |
| Planning | Bus only, taxi only, or a taxi to a terminal and a bus from there when no single bus fits.                                                                                                                                                      |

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

Bus search, and zones and fares, work from the GTFS feed alone, with no API or keys.

### Running everything, with sign-in and driver sign-up

This needs PostgreSQL (any recent version) and runs a development sign-in provider that stands in for
Amazon Cognito ([ADR 0011](docs/adr/0011-sign-in-and-accounts.md)). Never use it in production; it refuses to start there.

```sh
# 1. A database and a role (once)
createdb windscreen        # and a role the API can use; see apps/api/.env.example
# 2. The API: copy apps/api/.env.example to apps/api/.env, then set DATABASE_URL and the AUTH_* lines
#    to the development provider (AUTH_ISSUER=http://127.0.0.1:9000,
#    AUTH_JWKS_URL=http://127.0.0.1:9000/jwks.json, AUTH_ROLES_CLAIM=app_metadata.roles),
#    DOCUMENT_STORE=local and a LOCAL_STORAGE_SECRET of 32+ characters.
npm run db:migrate --workspace @windscreen/api
npm run dev --workspace @windscreen/api
# 3. The development sign-in provider; list staff emails to give them the admin role
DEV_IDP_ADMINS=you@example.test npm run dev:idp
# 4. The web app, with the settings in apps/web/.env.example
npm run dev:web
```

The development fares are invented, so to book a ride locally also set `TAXI_PRICING_FILE=config/pricing.dev.json`
in `apps/api/.env`; the API refuses that file in production. Then, to put pretend taxis on the map:

```sh
npm run dev:drivers        # 10 simulated cars that accept and complete rides (development only)
```

Open `http://localhost:3000`. Windscreen is three separate apps that share one account:

- **Taxi** (`/taxi`): search any place, street or business in Grenada (or drop a pin), see nearby cars, choose
  Standard, XL or Deluxe, press **Request**, then follow the driver, plate and PIN. Place search and its limits:
  [ADR 0012](docs/adr/0012-place-search.md). Presence and dispatch: [ADR 0013](docs/adr/0013-presence-and-dispatch.md).
- **Bus** (`/bus`): which zone bus to flag between two places, and the fare. No taxis here.
- **Drive** (`/drive`): driver sign-up and verification, then go online and take requests.

To try a driver for real, create a driver account, then sign in with the staff email on a second browser profile
and open `/review` to approve it. Rebuild the place index with `npm run osm:search`.

For Google-quality address search, set `NEXT_PUBLIC_GOOGLE_MAPS_KEY` in the web app's environment (see
[ADR 0014](docs/adr/0014-google-places-for-taxi.md)): the Taxi apps then use Google for search **and** the map
together, because Google's terms forbid its places on a non-Google map. The Bus app stays on OpenStreetMap. The design system is written
up in [apps/web/DESIGN.md](apps/web/DESIGN.md).

## Open decisions

These are deliberately left unset in code. Nothing is invented; unset values make the app say a
taxi tier is "not priced yet" instead of showing a made-up number.

| Decision                                                                          | Where it goes                                                    |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Taxi base fare, per km, per minute, minimum and hourly rate per tier              | `TAXI_PRICING_FILE` (see `apps/api/config/pricing.example.json`) |
| Pet fee                                                                           | same file                                                        |
| Driver service fee (amount and period)                                            | domain `DriverServiceFee`                                        |
| Payment provider                                                                  | not started                                                      |
| Google Maps Platform key, quotas and budget alerts                                | `GOOGLE_MAPS_API_KEY`, Google Cloud console                      |
| Identity provider for sign-in                                                     | `AUTH_ISSUER`, `AUTH_JWKS_URL`                                   |
| Tier policy (vehicle age, seats)                                                  | `PROPOSED_TIER_POLICY` in the domain package                     |
| Booking policy (lead time, pet limit)                                             | `DEFAULT_BOOKING_POLICY` in the domain package                   |
| Public-holiday calendar                                                           | `publicHolidays` in `apps/api/src/container.ts`                  |
| Document storage provider (private bucket, malware scan)                          | `DocumentStore` in `apps/api/src/modules/drivers`                |
| Face-matching provider for driver selfie checks                                   | `PROPOSED_IDENTITY_CHECK_POLICY` in the domain package           |
| Re-check interval and expiry warning for drivers                                  | `PROPOSED_COMPLIANCE_POLICY` in the domain package               |
| Police certificate of character for drivers                                       | not modelled (see ADR 0006)                                      |
| How long ride records and driver documents are kept                               | not decided (see ADR 0006 and 0007)                              |
| Street tile server for production (the public OSM server is light-use only)       | `NEXT_PUBLIC_TILE_URL`, see docs/adr/0009                        |
| Road shapes and place positions                                                   | imported; rerun `npm run osm:fetch` then `npm run osm:build`     |
| A source check of plates and insurance with the IRD, police, Transport Commission | ask the authorities; none is public (ADR 0010)                   |
| Zone 12 sticker colour, route 3 terminus, student fares                           | `data/gtfs/SOURCES.md`                                           |

## Contributing and security

- [CONTRIBUTING.md](CONTRIBUTING.md): how to set up, the code standards and how to open a pull request.
- [SECURITY.md](SECURITY.md): how to report a vulnerability, the threat model and the controls.
- [docs/review.md](docs/review.md): what is production-ready and what is still missing.

## License

[MIT](LICENSE).
