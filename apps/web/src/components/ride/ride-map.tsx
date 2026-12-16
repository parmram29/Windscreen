'use client';

import 'leaflet/dist/leaflet.css';
import type { LayerGroup, Map as LeafletMap } from 'leaflet';
import { useEffect, useRef, useState } from 'react';
import type { NearbyCar, Point } from '@/lib/ride-api';

const TILE_URL =
  process.env.NEXT_PUBLIC_TILE_URL ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  process.env.NEXT_PUBLIC_TILE_ATTRIBUTION ??
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const MAINLAND: [[number, number], [number, number]] = [
  [11.98, -61.82],
  [12.24, -61.56],
];
const INK = '#0d2538';

const CAR = (colour: string): string =>
  `<svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true"><rect x="3" y="3" width="26" height="26" rx="4" fill="${colour}" stroke="#fff" stroke-width="2"/><path d="M8 19.5v-3.2l2.2-4.6c.3-.6.9-1 1.6-1h8.4c.7 0 1.3.4 1.6 1l2.2 4.6v3.2" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/><path d="M7 19.5h18v3H7z" fill="#fff"/><circle cx="11.5" cy="22.8" r="1.6" fill="#fff"/><circle cx="20.5" cy="22.8" r="1.6" fill="#fff"/></svg>`;
const PICKUP = `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="#fff" stroke="${INK}" stroke-width="5"/></svg>`;
const DROPOFF = `<svg viewBox="0 0 26 34" width="30" height="39" aria-hidden="true"><path d="M13 32C13 32 2 20 2 12a11 11 0 0 1 22 0c0 8-11 20-11 20z" fill="${INK}" stroke="#fff" stroke-width="2"/><circle cx="13" cy="12" r="4.2" fill="#fff"/></svg>`;
const ME = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#1a73e8" fill-opacity=".2"/><circle cx="12" cy="12" r="5.5" fill="#1a73e8" stroke="#fff" stroke-width="2.5"/></svg>`;

type Leaflet = typeof import('leaflet');

interface RideMapProps {
  readonly me: Point | null;
  readonly pickup: Point | null;
  readonly dropoff: Point | null;
  readonly cars: readonly NearbyCar[];
  /** The driver of the ride in progress, drawn larger than the passing cars. */
  readonly driver: Point | null;
  /** While set, a fixed pin sits in the middle and the point under it is reported on moveend. */
  readonly picking: 'pickup' | 'dropoff' | null;
  readonly onCentre: (point: Point) => void;
  /** Move the map here when it changes. */
  readonly focus: Point | null;
  /** What to frame: the whole plan, the leg to the pick-up, or the trip itself. */
  readonly phase?: 'plan' | 'pickup' | 'trip';
  readonly label: string;
}

/**
 * The rider's map: nearby cars, the person's own position, pick-up and drop-off, and the driver
 * once one is assigned. In "picking" mode it works like other ride apps: drag the map under a pin.
 */
export function RideMap(props: RideMapProps) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const leafletRef = useRef<Leaflet | null>(null);
  const carLayer = useRef<LayerGroup | null>(null);
  const pinLayer = useRef<LayerGroup | null>(null);
  const [ready, setReady] = useState(false);
  const pickingRef = useRef(props.picking);
  const onCentreRef = useRef(props.onCentre);
  useEffect(() => {
    pickingRef.current = props.picking;
    onCentreRef.current = props.onCentre;
  });

  useEffect(() => {
    let cancelled = false;
    void import('leaflet').then((mod) => {
      const element = host.current;
      if (cancelled || element === null) return;
      const L = (mod as unknown as { default?: Leaflet }).default ?? mod;
      const map = L.map(element, { zoomSnap: 0.5, minZoom: 9, maxZoom: 18, zoomControl: false });
      L.control.zoom({ position: 'topright' }).addTo(map);
      map.fitBounds(MAINLAND);
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);
      map.on('moveend', () => {
        if (pickingRef.current === null) return;
        const c = map.getCenter();
        onCentreRef.current({ lat: c.lat, lng: c.lng });
      });
      leafletRef.current = L;
      mapRef.current = map;
      carLayer.current = L.layerGroup().addTo(map);
      pinLayer.current = L.layerGroup().addTo(map);
      setReady(true);
    });
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      setReady(false);
    };
  }, []);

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

  // Cars change every few seconds; redraw only that layer.
  useEffect(() => {
    const L = leafletRef.current;
    const layer = carLayer.current;
    if (!ready || L === null || layer === null) return;
    layer.clearLayers();
    for (const car of props.cars) {
      layer.addLayer(
        L.marker([car.position.lat, car.position.lng], {
          icon: L.divIcon({
            className: 'ws-car',
            html: CAR(car.tier === 'deluxe' ? '#5a3d00' : INK),
            iconSize: [34, 34],
            iconAnchor: [17, 17],
          }),
          interactive: false,
          keyboard: false,
        }),
      );
    }
  }, [ready, props.cars]);

  const { me, pickup, dropoff, driver, picking, focus } = props;
  const phase = props.phase ?? 'plan';
  const near = (n: number | undefined): string =>
    n === undefined ? '' : (Math.round(n * 250) / 250).toFixed(3);
  const fitKey = `${String(pickup?.lat)}${String(pickup?.lng)}${String(dropoff?.lat)}${String(dropoff?.lng)}${String(picking)}${phase}${phase === 'plan' ? '' : near(driver?.lat) + near(driver?.lng)}`;

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = pinLayer.current;
    if (!ready || L === null || map === null || layer === null) return;
    layer.clearLayers();
    const add = (
      p: Point,
      html: string,
      size: [number, number],
      anchor: [number, number],
      z: number,
      title: string,
    ): void => {
      layer.addLayer(
        L.marker([p.lat, p.lng], {
          icon: L.divIcon({ className: 'ws-pin', html, iconSize: size, iconAnchor: anchor }),
          title,
          alt: title,
          zIndexOffset: z,
          keyboard: false,
        }),
      );
    };
    if (me !== null) add(me, ME, [22, 22], [11, 11], 100, 'You are here');
    if (pickup !== null && picking !== 'pickup')
      add(pickup, PICKUP, [26, 26], [13, 13], 900, 'Pick-up');
    if (dropoff !== null && picking !== 'dropoff')
      add(dropoff, DROPOFF, [30, 39], [15, 39], 1000, 'Drop-off');
    if (pickup !== null && dropoff !== null && picking === null) {
      layer.addLayer(
        L.polyline(
          [
            [pickup.lat, pickup.lng],
            [dropoff.lat, dropoff.lng],
          ],
          { color: INK, weight: 4, opacity: 0.7, dashArray: '2 9', lineCap: 'round' },
        ),
      );
    }
    if (driver !== null) add(driver, CAR('#1a7f4b'), [34, 34], [17, 17], 1200, 'Your driver');
  }, [ready, me, pickup, dropoff, driver, picking]);

  // Frame what matters when the trip changes; not on every GPS tick.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || map === null || picking !== null) return;
    const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pts: [number, number][] = [];
    if (phase === 'plan' || phase === 'pickup') {
      if (pickup !== null) pts.push([pickup.lat, pickup.lng]);
    }
    if (phase === 'plan' || phase === 'trip') {
      if (dropoff !== null) pts.push([dropoff.lat, dropoff.lng]);
    }
    if (phase !== 'plan' && driver !== null) pts.push([driver.lat, driver.lng]);
    if (pts.length >= 2)
      map.fitBounds(pts, { padding: [70, 70], maxZoom: phase === 'plan' ? 16 : 17, animate });
    else if (pts.length === 1 && pts[0] !== undefined) map.setView(pts[0], 15, { animate });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fitKey, driver === null]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || map === null || focus === null) return;
    map.setView([focus.lat, focus.lng], Math.max(map.getZoom(), 15), { animate: true });
  }, [ready, focus]);

  return (
    <div className="relative h-full w-full">
      <div ref={host} role="region" aria-label={props.label} className="h-full w-full bg-land" />
      {picking === null ? null : (
        <div
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-1/2 z-[500] -translate-x-1/2 -translate-y-full"
          dangerouslySetInnerHTML={{ __html: DROPOFF }}
        />
      )}
    </div>
  );
}
