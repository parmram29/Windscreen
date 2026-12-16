import {
  distanceMeters,
  samePlace,
  terminalPlaceName,
  type BusNetwork,
  type BusZone,
  type Terminal,
} from '@windscreen/domain';

export interface TerminalSummary {
  readonly terminal: Terminal;
  /** Zones with at least one route that starts or ends here, in feed order. */
  readonly zones: readonly BusZone[];
  readonly routeCount: number;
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
    };
  });
}

/** Straight-line distance between two terminals in kilometres, for the map's dashed link. */
export function straightLineKm(a: Terminal, b: Terminal): number {
  return distanceMeters(a.position, b.position) / 1000;
}
