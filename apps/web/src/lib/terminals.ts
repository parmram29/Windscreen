import {
  distanceMeters,
  samePlace,
  terminalPlaceName,
  type BusNetwork,
  type BusZone,
  type Terminal,
} from '@windscreen/domain';
import { ISLAND_BOUNDS, ISLAND_COS, ISLAND_SCALE } from './island-map.generated';

export interface TerminalSummary {
  readonly terminal: Terminal;
  /** Zones with at least one route that starts or ends here, in feed order. */
  readonly zones: readonly BusZone[];
  readonly routeCount: number;
  /** Position on the island map. */
  readonly x: number;
  readonly y: number;
}

/** Where a latitude and longitude fall on the island map. */
export function toMap(lat: number, lng: number): { x: number; y: number } {
  return {
    x: (lng - ISLAND_BOUNDS.minLng) * ISLAND_COS * ISLAND_SCALE,
    y: (ISLAND_BOUNDS.maxLat - lat) * ISLAND_SCALE,
  };
}

/**
 * For each terminal: the zones and routes that start or end in its town. Buses run both ways, so a
 * route from St. George's to Sauteurs serves both terminals. Read from the feed, not hard-coded.
 */
export function summariseTerminals(network: BusNetwork): TerminalSummary[] {
  return network.terminals.map((terminal) => {
    const town = terminalPlaceName(terminal);
    const routes = network.routes.filter((route) =>
      route.places.some((p) => p.role !== 'via' && samePlace(p.name, town)),
    );
    const zoneIds = new Set(routes.map((r) => r.zoneId));
    const zones = [...network.zones.values()].filter((z) => zoneIds.has(z.id));
    return {
      terminal,
      zones,
      routeCount: routes.length,
      ...toMap(terminal.position.lat, terminal.position.lng),
    };
  });
}

/** Straight-line distance between two terminals in kilometres, for the map's dashed link. */
export function straightLineKm(a: Terminal, b: Terminal): number {
  return distanceMeters(a.position, b.position) / 1000;
}
