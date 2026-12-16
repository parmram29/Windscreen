# 0012. Place search: an OpenStreetMap name index, an optional geocoder, and a pin

- Status: accepted
- Date: 2026-12-16

## Context

A rider must be able to ask for a taxi to "any address". The first taxi screen only offered bus-network
places, which is wrong for a taxi. The question is what "any address" can honestly mean in Grenada.

We measured it. The OpenStreetMap extract for Grenada (fetched from Overpass, `npm run osm:search`) has
2,867 named features, of which only **4 carry a house number**. Grenada has no street-numbering scheme that
OpenStreetMap could hold, so a typed street address cannot be looked up there. What the data does hold is
193 places (towns, villages, bays), 1,252 named streets, and 1,132 businesses and landmarks. That is how
people in Grenada actually give directions.

## Decision

Three ways to name a place, all in one field, in this order of effort for the rider:

1. **A local name index** built from the OpenStreetMap extract (`data/osm/search-index.json`, 180 KB,
   committed). The API loads it at start and answers `GET /v1/places/search?q=` with every typed word
   matching the start of a word in a name ("gran ans" finds Grand Anse). Results are ranked by match
   quality; nearness to the rider lifts a result, it does not sort by distance. No third party sees what
   anyone types.
2. **An optional geocoder** behind the same endpoint, for house numbers and anything newer than the
   extract. It speaks the Nominatim API (`GEOCODER_URL`). It is off unless configured. We do not point it at
   the public openstreetmap.org instance: its
   [usage policy](https://operations.osmfoundation.org/policies/nominatim/) forbids autocomplete-style
   queries and bulk use. Run your own or use a hosted provider. A failure or a two-second timeout returns
   no extra results rather than an error.
3. **Choose on the map.** Drag the map under a fixed pin; `GET /v1/places/reverse` names the spot
   ("Church Street, Fort George", "Near Grand Anse", or "Dropped pin"). This always works, so a rider is
   never stuck, and it is the honest answer for an address that no data source knows.

Pick-up defaults to the phone's position when the rider allows location.

## Consequences

- We do not claim to find every address. The screen says "Nothing on the map by that name" and offers the pin.
- The index is a snapshot. Rebuild it with `npm run osm:search` when OpenStreetMap changes.
- Data is © OpenStreetMap contributors (ODbL); the attribution is on every map.
