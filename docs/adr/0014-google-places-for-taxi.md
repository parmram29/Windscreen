# 0014. Google Places and Google Maps for the Taxi app, when a key is configured

- Status: accepted. **Not yet verified against live Google**: there was no key in the build environment. The
  glue was tested against a stand-in for the Google API; see "Verification".
- Date: 2026-12-16

## Context

Riders compared the address search with Google's and found it inaccurate. The cause is data, not code:
OpenStreetMap holds 4 house-number addresses and about 1,100 businesses for Grenada
([ADR 0012](0012-place-search.md)). Only a commercial provider with its own Grenada data can close that gap.

Google's terms shape how it can be used. Its
[Places API policies](https://developers.google.com/maps/documentation/places/web-service/policies) say Places
data may be shown on a map only if it is a Google map, require Google's attribution when it is shown, and
restrict pre-fetching, caching and storing Places content (place IDs are exempt). The one carve-out for a
street address a user typed does not cover the list of suggestions. This app draws its maps with
OpenStreetMap, so Google search on an OpenStreetMap map would break those terms.

## Decision

The Taxi apps (rider `/taxi`, driver `/drive`, share page `/ride/<token>`) pick one provider for **both**
search and map:

- **With `NEXT_PUBLIC_GOOGLE_MAPS_KEY` set:** the address field uses the Places API (New) Autocomplete
  ([docs](https://developers.google.com/maps/documentation/places/web-service/place-autocomplete)): limited
  to Grenada (`includedRegionCodes: ['gd']`), biased toward the rider, with one session token from first
  keystroke to the pick; the pick fetches only `location`, `displayName` and `formattedAddress`. The map is
  Google Maps with the same markers. "Choose on the map" names the pin with Google's Geocoder, falling back to
  our own name.
- **Without a key:** unchanged: the OpenStreetMap name index and OpenStreetMap map.
- **If a Google call fails** (bad key, API not enabled, no route to Google) the field falls back to the
  OpenStreetMap name index, so it is never dead. Those results are our own data.
- **Bus app:** always OpenStreetMap. It never touches Google.
- **Nothing from Google is stored by us:** places chosen from Google are not added to "Recent" on the device.
  The ride keeps the pick-up and drop-off coordinates the rider chose, as the ride record needs them. Whether
  that counts as storing Places content under Google's terms should be confirmed with Google before launch.

The browser key is public by design. Restrict it at Google: HTTP referrers to our site only, and APIs to Maps
JavaScript API, Places API (New) and Geocoding API. Create a Map ID for production and set
`NEXT_PUBLIC_GOOGLE_MAP_ID`; the default `DEMO_MAP_ID` is for development.

## Consequences

- Cost: Google bills per use. Typing is debounced and one session token spans each search; see Google's
  [pricing](https://mapsplatform.google.com/pricing/) and set a budget alert before launch.
- Privacy: with a key, what a rider types and their position (for the bias) go to Google. The privacy notice
  must say so. Without a key, nothing is sent to a third party.
- The site sets no Content Security Policy yet; when it does, it must allow `maps.googleapis.com` and
  `*.gstatic.com` for the Taxi pages.
- Grenada has no street-numbering scheme, so even Google will mostly match places, streets and businesses.

## Verification

Run against a stand-in for the Google API in a headless browser: with a key the field asks for Grenada-only,
biased, session-tokened suggestions; a pick fetches coordinates and prices the trip; no OpenStreetMap tiles or
search requests are made; nothing is stored in Recent; a failing Google call falls back to our index. What is
**not** verified: real Google results, the real Maps rendering, quotas and billing.
