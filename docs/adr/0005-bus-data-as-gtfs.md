# 0005. Keep the bus network as a GTFS feed in the repository

- Status: accepted
- Date: 2026-12-11

## Context

Route, zone and fare data come from public sources that disagree in places and change when the
transport board publishes a new schedule. Editing them should not need a code change, and the
data should be usable by other tools.

## Decision

Store the network as a [GTFS Schedule](https://gtfs.org/schedule/reference/) feed in
`data/gtfs`: routes, terminals, zones as `networks.txt`, Fares v1 for fares, and one extension
file (`windscreen_route_places.txt`) for the places each route serves. `SOURCES.md` records the
source of every value and every known gap. The feed is validated in CI and loaded at start-up;
an invalid feed stops the API from starting.

## Consequences

- Fare and route changes are data pull requests anyone can review line by line.
- The feed has no trips or timetables, because buses do not run to one. Tools that expect them
  will see a routes-only feed.
- Sunday and public-holiday surcharges are a rule in code, since Fares v1 cannot express them.
