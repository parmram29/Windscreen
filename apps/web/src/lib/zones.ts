import {
  samePlace,
  terminalPlaceName,
  type BusNetwork,
  type BusRoute,
  type BusZone,
} from '@windscreen/domain';
import { zonesInOrder } from './bus-search';

export interface ZoneSummary {
  readonly zone: BusZone;
  readonly routes: readonly BusRoute[];
  /** Places the zone's buses name, the ones most routes share first, terminals left out. */
  readonly places: readonly string[];
}

/** Each zone with its routes and the places its buses go, for the colour wall. */
export function summariseZones(network: BusNetwork): ZoneSummary[] {
  const hubs = network.terminals.map((t) => terminalPlaceName(t));
  return zonesInOrder(network).map((zone) => {
    const routes = network.routes.filter((r) => r.zoneId === zone.id);
    const counts = new Map<string, number>();
    for (const route of routes) {
      for (const place of route.places) {
        if (hubs.some((h) => samePlace(h, place.name))) continue;
        counts.set(place.name, (counts.get(place.name) ?? 0) + 1);
      }
    }
    const places = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name);
    return { zone, routes, places };
  });
}
