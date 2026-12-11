# 0004. Matching riders to buses without live tracking

- Status: accepted
- Date: 2026-12-11

## Context

Grenada's buses are privately run vans that follow numbered routes inside colour-coded zones.
There is no live location feed, and a zone bus may leave its route a little within its zone
(for example along the Lance aux Épines main road). Most riders flag a bus at the roadside.

## Decision

- Where a route has a road shape, match the rider to the nearest point on it: up to 600 m walk is
  "on route", up to 900 m is "off route but often served", and the ride must be at least 400 m.
- Where a route has no shape yet, match on the place names the route serves. Results say which
  method was used (`on-route`, `off-route`, `by-place-name`) so the app can word them honestly.
- Show the zone and its sticker colour, the terminal the route starts from and the fare. Never
  show a bus arrival time.
- When no single bus serves both ends, offer a Standard taxi to the nearest useful terminal and
  a bus from there.

## Consequences

- Results are only as good as the shapes. Importing route geometry from OpenStreetMap is the
  biggest accuracy gain available.
- Thresholds live in `DEFAULT_MATCHING_POLICY` and can be tuned from real trips.
- A live tracker (such as the SGU shuttle) can be added later as an extra source without changing
  this model.
