# 0013. Driver presence, nearby cars, and how a request reaches a driver

- Status: accepted
- Date: 2026-12-16

## Context

Riders expect to see cars around them and a **Request** button; drivers expect to go online and receive
requests. The ride lifecycle (request, accept, arrive, start with PIN, complete, cancel) already existed
([ADR 0007](0007-rides-pin-and-location.md)). Missing: who is online, what a rider may see of them, and how
long a request waits.

## Decision

- **Online means a fresh position.** A driver is online while their app reports a position (`PUT
/v1/driver/presence`, every ~4 s). A row older than **45 s** counts as offline, so a closed app or lost
  signal drops the driver from the map without any cleanup job. Only approved, active drivers can report.
- **What a rider sees.** `GET /v1/drivers/nearby` is public (the map shows cars before sign-up) and returns
  only a position **rounded to 0.001° (about 110 m)**, the car type, and minutes away. No driver id, name,
  or plate. Within 8 km, at most 30 cars. Drivers on an active ride are excluded. It is rate limited per
  address. The trade-off: anyone can see roughly where taxis are. That is also true of hailing at a roadside,
  and the position is blurred; exact positions go only to the rider who has an accepted ride.
- **ETA** is straight-line distance times 1.4 at 25 km/h and is labelled "about". Road routing replaces it
  when a routing key is configured.
- **A request is a broadcast, not an assignment.** It is open to every nearby driver of that car type; the
  first to accept gets it (the database update is conditional, so two drivers cannot both win).
- **A request lives for 10 minutes.** After that drivers no longer see it and the rider's next `GET
/v1/rides/current` cancels it, so nobody is left waiting on a ghost request.
- **Prices.** A ride cannot be requested while its fare is unset (`NOT_PRICED`). Taxi rates are an open
  decision, so production has none. For development, `apps/api/config/pricing.dev.json` holds invented rates
  and is refused when `NODE_ENV=production`.

## Development simulator

`npm run dev:drivers` seeds `sim-driver-N` accounts and drives them along bus-route roads: they report
presence, accept the nearest request, collect the rider and finish. It refuses to run in production. It
exists so the rider screens can be tried without real drivers; it is not a feature.

## Not built

Pre-booking, surge pricing, multiple stops, tipping, payments (riders pay the driver directly), and push
notifications (the app polls every 3 to 5 s while open).
