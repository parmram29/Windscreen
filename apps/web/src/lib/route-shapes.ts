import type { MapLine } from '@/components/street-map';

type Shapes = Readonly<Record<string, readonly (readonly [number, number])[]>>;

let pending: Promise<Shapes> | undefined;

/**
 * The road each bus follows, from the OpenStreetMap import. The file is fetched once, only when a
 * result needs it. Until the import has run there is no file, and routes simply have no line.
 */
function loadShapes(): Promise<Shapes> {
  pending ??= fetch('/map/route-shapes.json')
    .then((response) => (response.ok ? (response.json() as Promise<Shapes>) : {}))
    .catch(() => ({}));
  return pending;
}

export async function shapeForRoute(routeId: string, colour: string): Promise<MapLine | null> {
  const points = (await loadShapes())[routeId];
  return points === undefined || points.length < 2 ? null : { points, colour };
}
