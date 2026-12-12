# 0009. OpenStreetMap for the street map, route shapes and place positions

- Status: proposed (first import run 2026-12-12: 58 of 85 places located, 30 of 49 routes drawn; see `data/osm/IMPORT.md`)
- Date: 2026-12-12

## Context

The bus feed names places but has no coordinates for them and no road shapes (ADR 0005). Riders
need to see where they are going, and taxi pick-up and drop-off need a map. The open decision in
the README was Google Maps Platform (keys, quotas, budget). The owner asked to build on
OpenStreetMap instead.

## Decision

- **Street tiles:** Leaflet (small, touch and keyboard friendly, works inside a Capacitor shell)
  with raster tiles. The tile address is `NEXT_PUBLIC_TILE_URL`; the default is the OpenStreetMap
  Foundation's public tile server, with the required attribution shown on the map and in the footer.
- **Place positions and route shapes:** imported once from OpenStreetMap through the Overpass API by
  `packages/domain/scripts/osm` (`npm run osm:fetch`, then `npm run osm:build`).
  - Each place the buses name is looked up as a settlement (town, village, hamlet, suburb) and,
    failing that, a road of the same name. Names are matched with the same normaliser the search
    uses. A place not found gets no pin; nothing is guessed.
  - Each route is drawn along real roads between its places with A\* over the OSM road graph,
    preferring main roads and honouring one-way signs. The feed lists "via" places in schedule
    order, which is not always road order, so vias are ordered by their position along the
    origin-to-destination road. Spurs are removed and the line is simplified to 5 m.
  - The download tries several public Overpass servers in turn (`overpass-api.de`,
    `overpass.private.coffee`, `overpass.kumi.systems`), because any one can be down or refuse a
    cloud address; a server that answers 200 with an HTML error page counts as down. Set
    `OVERPASS_URL` to use others.
  - A route is drawn only when both its origin and destination are located, so a line never stops
    at some other place. Routes missing a via place are listed as possibly cutting a corner.
  - Outputs: `data/gtfs/windscreen_place_positions.txt`, `data/gtfs/shapes.txt`,
    `apps/web/public/map/route-shapes.json`, and `data/osm/IMPORT.md`, which lists what was not
    found and which routes to check by eye.
- The app shows a bus line only when a shape exists, and a pin only when a position exists.
  Routing for taxis is not built; the app shows the straight-line distance and says so.

## Consequences

- **The public tile server is not for production traffic.** The OSM tile usage policy allows light
  use with attribution and no bulk download, and gives no guarantee. Before launch, set
  `NEXT_PUBLIC_TILE_URL` to a tile provider or our own tile server. The offline worker does not
  cache tiles, to stay within the policy.
- **ODbL.** Positions, shapes and the report are a database derived from OpenStreetMap and must be
  credited ("© OpenStreetMap contributors") and offered under the ODbL if the app is public. The raw
  download is not committed (`data/osm/raw` is ignored); only derived files are.
- Capacitor webviews send a different Referer from a browser; check the tile provider's rules for
  native shells before shipping store apps.
- OSM road data in Grenada is incomplete in places. A route that cannot be joined, or one that
  looks wrong, is listed in `data/osm/IMPORT.md` and left without a line rather than drawn wrongly.
- Google Maps stays an option for geocoding and routing later. It is no longer needed for the map.
