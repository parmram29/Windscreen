'use client';

import { useEffect, useRef, useState } from 'react';
import { GOOGLE_MAP_ID, mapsLibrary, markerLibrary } from '@/lib/google-maps';
import type { Point } from '@/lib/ride-api';
import { CAR, DROPOFF, INK, ME, PICKUP } from './map-icons';
import type { RideMapProps } from './ride-map';

const GRENADA = { north: 12.25, south: 11.97, west: -61.85, east: -61.55 };

/** The same map as `RideMap`, drawn with Google Maps. Used when a Google key is configured. */
export function GoogleRideMap(props: RideMapProps) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markerLib = useRef<google.maps.MarkerLibrary | null>(null);
  const carMarkers = useRef<google.maps.marker.AdvancedMarkerElement[]>([]);
  const pinMarkers = useRef<google.maps.marker.AdvancedMarkerElement[]>([]);
  const line = useRef<google.maps.Polyline | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const pickingRef = useRef(props.picking);
  const onCentreRef = useRef(props.onCentre);
  useEffect(() => {
    pickingRef.current = props.picking;
    onCentreRef.current = props.onCentre;
  });

  useEffect(() => {
    let cancelled = false;
    Promise.all([mapsLibrary(), markerLibrary()])
      .then(([maps, marker]) => {
        const element = host.current;
        if (cancelled || element === null) return;
        const map = new maps.Map(element, {
          mapId: GOOGLE_MAP_ID,
          center: { lat: 12.1, lng: -61.68 },
          zoom: 11,
          minZoom: 9,
          disableDefaultUI: true,
          zoomControl: true,
          gestureHandling: 'greedy',
          clickableIcons: false,
          keyboardShortcuts: true,
        });
        map.fitBounds(GRENADA);
        map.addListener('idle', () => {
          if (pickingRef.current === null) return;
          const c = map.getCenter();
          if (c !== undefined) onCentreRef.current({ lat: c.lat(), lng: c.lng() });
        });
        markerLib.current = marker;
        mapRef.current = map;
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      mapRef.current = null;
      setReady(false);
    };
  }, []);

  const place = (
    p: Point,
    html: string,
    title: string,
    z: number,
    centred: boolean,
  ): google.maps.marker.AdvancedMarkerElement | null => {
    const lib = markerLib.current;
    const map = mapRef.current;
    if (lib === null || map === null) return null;
    const content = document.createElement('div');
    content.innerHTML = html;
    if (centred) content.style.transform = 'translateY(50%)';
    return new lib.AdvancedMarkerElement({
      map,
      position: { lat: p.lat, lng: p.lng },
      content,
      title,
      zIndex: z,
      gmpClickable: false,
    });
  };

  // Cars change every few seconds; redraw only those.
  useEffect(() => {
    if (!ready) return;
    for (const m of carMarkers.current) m.map = null;
    carMarkers.current = props.cars
      .map((car) =>
        place(car.position, CAR(car.tier === 'deluxe' ? '#5a3d00' : INK), 'Taxi', 10, true),
      )
      .filter((m): m is google.maps.marker.AdvancedMarkerElement => m !== null);
  }, [ready, props.cars]);

  const { me, pickup, dropoff, driver, picking, focus } = props;
  const phase = props.phase ?? 'plan';
  const near = (n: number | undefined): string =>
    n === undefined ? '' : (Math.round(n * 250) / 250).toFixed(3);
  const fitKey = `${String(pickup?.lat)}${String(pickup?.lng)}${String(dropoff?.lat)}${String(dropoff?.lng)}${String(picking)}${phase}${phase === 'plan' ? '' : near(driver?.lat) + near(driver?.lng)}`;

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || map === null) return;
    for (const m of pinMarkers.current) m.map = null;
    const made: (google.maps.marker.AdvancedMarkerElement | null)[] = [];
    if (me !== null) made.push(place(me, ME, 'You are here', 100, true));
    if (pickup !== null && picking !== 'pickup')
      made.push(place(pickup, PICKUP, 'Pick-up', 900, true));
    if (dropoff !== null && picking !== 'dropoff')
      made.push(place(dropoff, DROPOFF, 'Drop-off', 1000, false));
    if (driver !== null) made.push(place(driver, CAR('#1a7f4b'), 'Your driver', 1200, true));
    pinMarkers.current = made.filter(
      (m): m is google.maps.marker.AdvancedMarkerElement => m !== null,
    );

    line.current?.setMap(null);
    line.current = null;
    if (pickup !== null && dropoff !== null && picking === null) {
      line.current = new google.maps.Polyline({
        map,
        path: [pickup, dropoff],
        strokeOpacity: 0,
        icons: [
          {
            icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.7, strokeColor: INK, scale: 3 },
            offset: '0',
            repeat: '12px',
          },
        ],
        clickable: false,
      });
    }
  }, [ready, me, pickup, dropoff, driver, picking]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || map === null || picking !== null) return;
    const pts: Point[] = [];
    if ((phase === 'plan' || phase === 'pickup') && pickup !== null) pts.push(pickup);
    if ((phase === 'plan' || phase === 'trip') && dropoff !== null) pts.push(dropoff);
    if (phase !== 'plan' && driver !== null) pts.push(driver);
    if (pts.length >= 2) {
      const bounds = new google.maps.LatLngBounds();
      for (const p of pts) bounds.extend(p);
      map.fitBounds(bounds, 70);
      const cap = phase === 'plan' ? 16 : 17;
      google.maps.event.addListenerOnce(map, 'idle', () => {
        if ((map.getZoom() ?? 0) > cap) map.setZoom(cap);
      });
    } else if (pts[0] !== undefined) {
      map.setCenter(pts[0]);
      map.setZoom(15);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fitKey, driver === null]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || map === null || focus === null) return;
    map.panTo(focus);
    map.setZoom(Math.max(map.getZoom() ?? 0, 15));
  }, [ready, focus]);

  return (
    <div className="relative h-full w-full">
      <div ref={host} role="region" aria-label={props.label} className="h-full w-full bg-land" />
      {failed ? (
        <p role="alert" className="absolute inset-x-4 top-4 z-10 bg-salt p-3 font-semibold">
          The map could not load. Check your connection and reload.
        </p>
      ) : null}
      {picking === null ? null : (
        <div
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-full"
          dangerouslySetInnerHTML={{ __html: DROPOFF }}
        />
      )}
    </div>
  );
}
