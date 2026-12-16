'use client';

import 'leaflet/dist/leaflet.css';
import type { LatLng } from '@windscreen/domain';
import type { LayerGroup, Map as LeafletMap } from 'leaflet';
import { useEffect, useRef, useState } from 'react';
import type { TerminalSummary } from '@/lib/terminals';

export interface MapPoint {
  readonly name: string;
  readonly position: LatLng;
}

/** The road a bus follows, as [lat, lng] pairs, and the colour of its zone sticker. */
export interface MapLine {
  readonly points: readonly (readonly [number, number])[];
  readonly colour: string;
}

interface StreetMapProps {
  readonly from: MapPoint | null;
  readonly to: MapPoint | null;
  readonly terminals: readonly TerminalSummary[];
  readonly line: MapLine | null;
  /** Names the person typed that we cannot place on the map yet. */
  readonly unlocated: readonly string[];
}

// Streets from OpenStreetMap. The public tile server is for light use: point NEXT_PUBLIC_TILE_URL
// at a tile provider (or our own server) before launch. See docs/adr/0009-openstreetmap-map.md.
const TILE_URL =
  process.env.NEXT_PUBLIC_TILE_URL ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  process.env.NEXT_PUBLIC_TILE_ATTRIBUTION ??
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/** Grenada's main island; the map opens here and returns here when nothing is chosen. */
const MAINLAND: [[number, number], [number, number]] = [
  [11.98, -61.82],
  [12.24, -61.56],
];

const INK = '#0d2538';
const PICKUP_ICON = `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="#fff" stroke="${INK}" stroke-width="5"/></svg>`;
const DROPOFF_ICON = `<svg viewBox="0 0 26 34" width="30" height="39" aria-hidden="true"><path d="M13 32C13 32 2 20 2 12a11 11 0 0 1 22 0c0 8-11 20-11 20z" fill="${INK}" stroke="#fff" stroke-width="2"/><circle cx="13" cy="12" r="4.2" fill="#fff"/></svg>`;
const BUS_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3.5" width="14" height="14" rx="3"/><path d="M5 11h14M8.5 21v-3M15.5 21v-3"/></svg>`;

type Leaflet = typeof import('leaflet');

/**
 * A street map of Grenada. Pick-up and drop-off are the featured pins; bus terminals are small
 * quiet markers that open a note about the buses that use them; a bus route is drawn in its zone
 * colour when its road shape is known. Tiles are OpenStreetMap; keyboard and touch work as in any
 * Leaflet map.
 */
export function StreetMap({ from, to, terminals, line, unlocated }: StreetMapProps) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const leafletRef = useRef<Leaflet | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);
  const [ready, setReady] = useState(false);
  const [tilesFailed, setTilesFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void import('leaflet').then((mod) => {
      const element = host.current;
      if (cancelled || element === null) return;
      const L = (mod as unknown as { default?: Leaflet }).default ?? mod;
      const map = L.map(element, { zoomSnap: 0.5, minZoom: 9, maxZoom: 18 });
      map.fitBounds(MAINLAND);
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION })
        .on('tileerror', () => {
          setTilesFailed(true);
        })
        .on('tileload', () => {
          setTilesFailed(false);
        })
        .addTo(map);
      leafletRef.current = L;
      mapRef.current = map;
      layerRef.current = L.layerGroup().addTo(map);
      setReady(true);
    });
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
      setReady(false);
    };
  }, []);

  // The element can change size (rotating a phone, resizing a window); Leaflet must be told.
  useEffect(() => {
    const element = host.current;
    if (element === null) return;
    const watcher = new ResizeObserver(() => {
      mapRef.current?.invalidateSize();
    });
    watcher.observe(element);
    return () => {
      watcher.disconnect();
    };
  }, []);

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!ready || L === null || map === null || layer === null) return;
    layer.clearLayers();
    const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    for (const t of terminals) {
      const marker = L.marker([t.terminal.position.lat, t.terminal.position.lng], {
        icon: L.divIcon({
          className: 'ws-terminal',
          html: BUS_ICON,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        }),
        title: t.terminal.name,
        alt: t.terminal.name,
        zIndexOffset: -500,
      });
      marker.bindPopup(terminalNote(t), { closeButton: true, maxWidth: 240 });
      layer.addLayer(marker);
    }

    const bounds: [number, number][] = [];
    if (line !== null && line.points.length > 1) {
      const points = line.points.map((p): [number, number] => [p[0], p[1]]);
      layer.addLayer(
        L.polyline(points, {
          color: INK,
          weight: 9,
          opacity: 0.85,
          lineCap: 'round',
          lineJoin: 'round',
        }),
      );
      layer.addLayer(
        L.polyline(points, {
          color: line.colour,
          weight: 5,
          opacity: 1,
          lineCap: 'round',
          lineJoin: 'round',
        }),
      );
      bounds.push(...points);
    }
    if (from !== null) {
      const at: [number, number] = [from.position.lat, from.position.lng];
      layer.addLayer(
        L.marker(at, {
          icon: L.divIcon({
            className: 'ws-pin',
            html: PICKUP_ICON,
            iconSize: [26, 26],
            iconAnchor: [13, 13],
          }),
          title: `Pick-up: ${from.name}`,
          alt: `Pick-up: ${from.name}`,
          zIndexOffset: 900,
        }).bindTooltip(from.name, {
          permanent: true,
          direction: 'top',
          offset: [0, -12],
          className: 'ws-tip',
        }),
      );
      bounds.push(at);
    }
    if (to !== null) {
      const at: [number, number] = [to.position.lat, to.position.lng];
      // Put the label on the side with more room: toward the middle of what is shown.
      const middle = from === null ? -61.69 : (from.position.lng + to.position.lng) / 2;
      const dropSide = to.position.lng > middle ? 'left' : 'right';
      layer.addLayer(
        L.marker(at, {
          icon: L.divIcon({
            className: 'ws-pin',
            html: DROPOFF_ICON,
            iconSize: [30, 39],
            iconAnchor: [15, 39],
          }),
          title: `Drop-off: ${to.name}`,
          alt: `Drop-off: ${to.name}`,
          zIndexOffset: 1000,
        }).bindTooltip(to.name, {
          permanent: true,
          direction: dropSide,
          offset: [dropSide === 'left' ? -14 : 14, -20],
          className: 'ws-tip',
        }),
      );
      bounds.push(at);
    }

    if (bounds.length >= 2) map.fitBounds(bounds, { padding: [56, 56], maxZoom: 15, animate });
    else if (bounds.length === 1 && bounds[0] !== undefined)
      map.setView(bounds[0], 14, { animate });
    else map.fitBounds(MAINLAND, { animate });
  }, [ready, from, to, terminals, line]);

  return (
    <figure className="isolate">
      <div
        ref={host}
        role="region"
        aria-label="Street map of Grenada. Use the plus and minus keys to zoom and the arrow keys to move."
        className="h-[16rem] w-full overflow-hidden rounded-[4px] bg-land sm:h-[24rem] lg:h-[30rem]"
      />
      <figcaption className="mt-2 grid gap-1 text-sm text-muted">
        {unlocated.length > 0 ? (
          <p role="status">
            {unlocated.join(' and ')} {unlocated.length === 1 ? 'is' : 'are'} not on the map yet.
            The bus and taxi details below still apply.
          </p>
        ) : null}
        {tilesFailed ? (
          <p role="status">
            The street tiles did not load. Check your connection; everything below still works.
          </p>
        ) : null}
      </figcaption>
    </figure>
  );
}

/** The note that opens from a bus terminal marker. Built from text nodes, never from markup. */
function terminalNote(t: TerminalSummary): HTMLElement {
  const root = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = t.terminal.name;
  root.append(title);

  const chips = document.createElement('div');
  chips.className = 'ws-chips';
  for (const zone of t.zones) {
    const chip = document.createElement('span');
    chip.textContent = zone.id.replace(/^zone-/, '');
    chip.title = `${zone.name}, ${zone.stickerColour.toLowerCase()} sticker`;
    chip.style.backgroundColor = zone.colourHex;
    chip.style.color = zone.textHex;
    chips.append(chip);
  }
  root.append(chips);

  const detail = document.createElement('p');
  detail.textContent = `Buses in ${String(t.zones.length)} zones leave here. ${String(t.routeCount)} routes.`;
  const link = document.createElement('a');
  link.href = '/bus/routes';
  link.textContent = 'See bus routes';
  root.append(detail, link);
  return root;
}
