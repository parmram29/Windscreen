import { afterEach, describe, expect, it, vi } from 'vitest';
import { distanceMeters, polylineLengthMeters, type LatLng } from '../src/index.ts';
import { buildRouteShape } from '../scripts/osm/build-shape.ts';
import type { OsmElement, OsmWay } from '../scripts/osm/osm-types.ts';
import { runOverpass } from '../scripts/osm/overpass.ts';
import { resolvePlaces } from '../scripts/osm/resolve-places.ts';
import {
  buildRoadGraph,
  removeSpurs,
  shortestPath,
  simplify,
  snapToRoad,
} from '../scripts/osm/road-graph.ts';

/** A way along a straight line of nodes, ids starting at `first`. */
function way(
  id: number,
  first: number,
  from: LatLng,
  to: LatLng,
  steps: number,
  tags: Record<string, string>,
): OsmWay {
  const nodes: number[] = [];
  const geometry: { lat: number; lon: number }[] = [];
  for (let i = 0; i <= steps; i += 1) {
    nodes.push(first + i);
    geometry.push({
      lat: from.lat + ((to.lat - from.lat) * i) / steps,
      lon: from.lng + ((to.lng - from.lng) * i) / steps,
    });
  }
  return { type: 'way', id, nodes, geometry, tags };
}

/** The same way, with its first node replaced so it joins another way at that node. */
function joinedAt(w: OsmWay, node: number): OsmWay {
  return { ...w, nodes: [node, ...w.nodes.slice(1)] };
}

/*
 * A small island. A main road runs west to east along lat 12.00; a lane takes a shorter-looking
 * but residential detour; a spur road climbs north from the middle of the main road.
 *
 *   A(-61.80) ---- M(-61.78) ---- B(-61.76)
 *                    |
 *                    S (spur, north)
 */
const A = { lat: 12, lng: -61.8 };
const M = { lat: 12, lng: -61.78 };
const B = { lat: 12, lng: -61.76 };
const S = { lat: 12.01, lng: -61.78 };
const ways: OsmWay[] = [
  way(1, 100, A, M, 4, { highway: 'primary', name: 'Main Road' }),
  way(2, 104, M, B, 4, { highway: 'primary', name: 'Main Road' }),
  joinedAt(way(3, 200, M, S, 4, { highway: 'residential', name: 'Spur Lane' }), 104),
];

describe('road graph', () => {
  const graph = buildRoadGraph(ways, true);

  it('snaps a point to the nearest road node and refuses one too far away', () => {
    const snap = snapToRoad(graph, { lat: 12.0002, lng: -61.7901 }, 400);
    expect(snap).not.toBeNull();
    expect(snap?.meters).toBeLessThan(100);
    expect(snapToRoad(graph, { lat: 12.3, lng: -61.5 }, 400)).toBeNull();
  });

  it('finds the road path and returns null between unjoined roads', () => {
    const a = snapToRoad(graph, A)?.node as number;
    const b = snapToRoad(graph, B)?.node as number;
    const path = shortestPath(graph, a, b);
    expect(path?.[0]).toBe(a);
    expect(path?.at(-1)).toBe(b);
    const island = buildRoadGraph(
      [
        ...ways,
        way(9, 900, { lat: 12.2, lng: -61.5 }, { lat: 12.21, lng: -61.5 }, 3, {
          highway: 'primary',
        }),
      ],
      true,
    );
    expect(
      shortestPath(island, a, snapToRoad(island, { lat: 12.2, lng: -61.5 })?.node as number),
    ).toBeNull();
  });

  it('prefers a main road over a shorter residential one', () => {
    // Two ways between the same nodes: a long primary road and a shorter residential lane.
    const p = way(10, 300, A, B, 8, { highway: 'primary' });
    const lane: OsmWay = {
      type: 'way',
      id: 11,
      nodes: [300, 999, 308],
      geometry: [
        { lat: A.lat, lon: A.lng },
        { lat: 12.0003, lon: -61.78 },
        { lat: B.lat, lon: B.lng },
      ],
      tags: { highway: 'residential' },
    };
    const g = buildRoadGraph([p, lane], true);
    expect(shortestPath(g, 300, 308)).not.toContain(999);
  });

  it('respects one-way roads, and can ignore them', () => {
    const oneWay = way(20, 400, A, B, 4, { highway: 'primary', oneway: 'yes' });
    const legal = buildRoadGraph([oneWay], true);
    expect(shortestPath(legal, 400, 404)).not.toBeNull();
    expect(shortestPath(legal, 404, 400)).toBeNull();
    expect(shortestPath(buildRoadGraph([oneWay], false), 404, 400)).not.toBeNull();
  });
});

describe('removeSpurs and simplify', () => {
  it('collapses out-and-back detours', () => {
    expect(removeSpurs([1, 2, 3, 4, 3, 2, 5])).toEqual([1, 2, 5]);
    expect(removeSpurs([1, 1, 2, 2, 3])).toEqual([1, 2, 3]);
  });

  it('keeps the ends and the corners, drops the points on a straight line', () => {
    const line: LatLng[] = [
      { lat: 12, lng: -61.8 },
      { lat: 12, lng: -61.79 },
      { lat: 12, lng: -61.78 },
      { lat: 12.01, lng: -61.78 },
    ];
    const out = simplify(line, 5);
    expect(out).toEqual([line[0], line[2], line[3]]);
  });
});

describe('buildRouteShape', () => {
  const graphs = { oneWay: buildRoadGraph(ways, true), twoWay: buildRoadGraph(ways, false) };

  it('draws the road from origin to destination', () => {
    const shape = buildRouteShape(graphs, [
      { name: 'A', position: A },
      { name: 'B', position: B },
    ]);
    if ('error' in shape) throw new Error(shape.error);
    expect(shape.meters).toBeGreaterThan(3500);
    expect(shape.meters).toBeLessThan(4500);
    expect(shape.points[0]).toEqual(expect.objectContaining({ lat: 12 }));
  });

  it('puts via places in road order, whatever order the feed lists them in', () => {
    const near = { lat: 12, lng: -61.7901 };
    const far = { lat: 12, lng: -61.7701 };
    const inOrder = buildRouteShape(graphs, [
      { name: 'A', position: A },
      { name: 'near', position: near },
      { name: 'far', position: far },
      { name: 'B', position: B },
    ]);
    const swapped = buildRouteShape(graphs, [
      { name: 'A', position: A },
      { name: 'far', position: far },
      { name: 'near', position: near },
      { name: 'B', position: B },
    ]);
    if ('error' in inOrder || 'error' in swapped) throw new Error('no shape');
    expect(swapped.points).toEqual(inOrder.points);
    expect(swapped.warnings).toEqual([]);
  });

  it('does not wander up a side street for a stop on it', () => {
    const shape = buildRouteShape(graphs, [
      { name: 'A', position: A },
      { name: 'spur', position: S },
      { name: 'B', position: B },
    ]);
    if ('error' in shape) throw new Error(shape.error);
    // The bus goes up the spur and back, which is removed; the line stays on the main road.
    expect(polylineLengthMeters(shape.points)).toBeLessThan(shape.baselineMeters * 1.05);
  });

  it('says why a route cannot be drawn', () => {
    const lonely = buildRouteShape(graphs, [
      { name: 'A', position: A },
      { name: 'far away', position: { lat: 12.4, lng: -61.5 } },
    ]);
    expect(lonely).toEqual({ error: 'fewer than two stops are on a road' });

    const split = buildRoadGraph(
      [
        ...ways,
        way(9, 900, { lat: 12.2, lng: -61.5 }, { lat: 12.21, lng: -61.5 }, 3, {
          highway: 'primary',
        }),
      ],
      true,
    );
    const result = buildRouteShape(
      {
        oneWay: split,
        twoWay: buildRoadGraph(
          [
            ...ways,
            way(9, 900, { lat: 12.2, lng: -61.5 }, { lat: 12.21, lng: -61.5 }, 3, {
              highway: 'primary',
            }),
          ],
          false,
        ),
      },
      [
        { name: 'A', position: A },
        { name: 'islet', position: { lat: 12.2, lng: -61.5 } },
      ],
    );
    expect(result).toEqual({ error: 'the origin and destination are not joined by road' });
  });
});

describe('resolvePlaces', () => {
  const elements: OsmElement[] = [
    { type: 'node', id: 1, lat: 12.05, lon: -61.75, tags: { place: 'town', name: "St. George's" } },
    { type: 'node', id: 2, lat: 12.0, lon: -61.77, tags: { place: 'hamlet', name: 'Gouyave' } },
    { type: 'node', id: 3, lat: 12.1, lon: -61.7, tags: { place: 'village', name: 'Gouyave' } },
    { type: 'node', id: 4, lat: 12.2, lon: -61.6, tags: { amenity: 'cafe', name: 'Sauteurs' } },
    ...ways,
  ];

  it('matches spellings and prefers the larger settlement', () => {
    const { found } = resolvePlaces(['Saint Georges', 'gouyave'], elements);
    expect(found.get('Saint Georges')?.source).toBe('node/1');
    expect(found.get('gouyave')?.source).toBe('node/3');
  });

  it('falls back to a named road, and reports what it cannot find', () => {
    const { found, missing } = resolvePlaces(['Main Road', 'Sauteurs', 'Nowhere'], elements);
    expect(found.get('Main Road')?.source).toBe('way/1');
    // A cafe is not a settlement, so the name is not located.
    expect(missing).toEqual(['Sauteurs', 'Nowhere']);
  });

  it('measures real distances', () => {
    expect(distanceMeters(A, B)).toBeGreaterThan(4000);
  });
});

describe('runOverpass', () => {
  const ok = (): Response =>
    new Response(JSON.stringify({ elements: [{ type: 'node', id: 1, lat: 12, lon: -61.7 }] }));
  const downPage = (): Response =>
    new Response(
      '<html><p><strong>Error</strong>: runtime error: open64: 2 No such file or directory /opt/osm/db//osm3s_osm_base</p></html>',
    );
  const fast = { retryDelayMs: 0, attemptsPerEndpoint: 2 };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('moves to the next server when one answers 200 with an HTML error page', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      calls.push(url);
      return Promise.resolve(url.includes('a.example') ? downPage() : ok());
    });
    const result = await runOverpass('q', {
      ...fast,
      endpoints: ['https://a.example/x', 'https://b.example/x'],
    });
    expect(result.elements).toHaveLength(1);
    expect(calls).toEqual(['https://a.example/x', 'https://b.example/x']);
  });

  it('retries a busy server, then falls through when the connection drops', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      calls.push(url);
      if (url.includes('a.example')) return Promise.resolve(new Response('busy', { status: 429 }));
      if (url.includes('b.example')) return Promise.reject(new Error('Connection reset by peer'));
      return Promise.resolve(ok());
    });
    await runOverpass('q', {
      ...fast,
      endpoints: ['https://a.example', 'https://b.example', 'https://c.example'],
    });
    expect(calls).toEqual([
      'https://a.example',
      'https://a.example',
      'https://b.example',
      'https://b.example',
      'https://c.example',
    ]);
  });

  it('lists every server and why it failed when none work', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(downPage()));
    await expect(
      runOverpass('q', { ...fast, endpoints: ['https://a.example', 'https://b.example'] }),
    ).rejects.toThrow(/a\.example: server error: open64[\s\S]*b\.example: server error/);
  });
});
