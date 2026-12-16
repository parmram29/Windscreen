# Bus network data: sources and confidence

This folder is Grenada's public bus network in [GTFS Schedule](https://gtfs.org/documentation/schedule/reference/) form, so any GTFS tool can read it. Fares are the adult fares effective **Friday 1 January 2027**.

## What is in the feed

| File                                    | Contents                                                                                                                    |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `agency.txt`                            | The Grenada Transport Commission, which regulates the privately operated buses.                                             |
| `routes.txt`                            | All 49 routes: 46 on mainland Grenada and 3 on Carriacou.                                                                   |
| `networks.txt`, `route_networks.txt`    | The 9 mainland zones and 3 Carriacou zones, each with its windscreen sticker colour.                                        |
| `fare_attributes.txt`, `fare_rules.txt` | Adult fare for each route, paid on board in EC$.                                                                            |
| `stops.txt`                             | The 3 terminals: St. George's, Grenville and Sauteurs.                                                                      |
| `feed_info.txt`                         | Feed version and start date.                                                                                                |
| `windscreen_route_places.txt`           | **Windscreen extension.** The places each route names (origin, via, destination). GTFS tools ignore files they do not know. |

## Sources

1. **Route list, codes, zone colours and 2027 fares:** [WikiGrenada, Grenada Bus Routes](https://wikigrenada.com/wiki/Grenada_Bus_Routes), read 11 December 2026. That page cites the Grenada Transport Commission's _Public Bus Fare Schedule: routes and fares effective Friday 1 January 2027_ (9 December 2026). WikiGrenada's text is CC BY-NC-SA 4.0; this feed takes only the facts (route names and fares), not its text.
2. **Fare change and count of routes:** Prime Minister's Office, [Public bus fares to increase 1 January 2027](https://nowgrenada.com/2026/12/public-bus-fares-to-increase-1-jan-2027/), NOW Grenada, December 2026. Confirms 46 mainland routes (EC$1.00 more on 32 routes, EC$0.50 more on 14) and that fares for students in uniform are unchanged for at least 12 months.
3. **Which zones leave which terminal:** National Bus Association map posted on its Instagram account (`national_bus_association`): zones 1 to 8 leave St. George's, zones 2, 6 and 9 leave Grenville, zones 5 and 9 leave Sauteurs. The same post says every bus carries its zone colour on a sticker at the top left of the windscreen.
4. **Terminal location and hours:** Grenada Ports Authority, [Public transportation](https://www.grenadaports.com/index.php/port-services/public-transportation): the St. George's terminal is on Melville Street and buses run regularly on weekdays from 7:00 am to 7:00 pm.
5. **Terminal coordinates:** town centres from the English Wikipedia articles for St. George's, Grenville and Sauteurs.
6. **Places, roads and the street map:** © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright). Place positions (`windscreen_place_positions.txt`) and road shapes (`shapes.txt`) are derived from it by `packages/domain/scripts/osm`; `data/osm/IMPORT.md` records the download date and what was and was not found. Street tiles are loaded by the app from the tile server set in `NEXT_PUBLIC_TILE_URL`. No fares or route names come from OpenStreetMap.

## Known gaps and conflicts

Each of these is open until someone confirms it on the ground or from the Commission's own schedule.

- **Route shapes come from OpenStreetMap, not from the Commission.** The importer draws each route along roads between the places it names. The Commission publishes no shapes, so a line is the likely road, not a surveyed one. Matching still uses place names. Routes that could not be drawn are listed in `data/osm/IMPORT.md`.
- **Terminal coordinates are town centres**, not the terminals themselves.
- **No trips or timetables.** Grenada's buses leave when full, not on a timetable, so `trips.txt`, `stop_times.txt` and `calendar.txt` are left out. Strict GTFS validators will report them missing.
- **Via places are in the order the schedule names them**, which is not always the order the bus passes them.
- **2W fare:** the schedule prints EC$3.50; the Commission's website and booklet print EC$4.00. The feed uses EC$4.00.
- **4W and 4WF** have the same description but different fares (EC$3.50 and EC$4.25). The source does not explain why.
- **Route 3** is listed as going to "Marian, Calivigny". The feed treats Marian as the destination and Calivigny as a place on the way.
- **Carriacou routes** have no via places, and route 12's sticker colour is not confirmed.
- **Sundays and public holidays** add EC$1.00 to every route. GTFS fare files cannot express this, so the rule lives in `packages/domain/src/bus/fares.ts`.
- **Student fares** are not published by the Commission and are not in the feed.
- **Sticker colour hex codes** are this project's rendering of the colour names, not official values.
- **Buses that leave their route.** Riders report that a zone's buses will go a short way off their printed route inside the zone (for example along the Lance aux Épines main road). The app models this as a wider, lower-confidence match, not as extra routes.
