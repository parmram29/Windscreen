'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  currentRide,
  getNearby,
  getRide,
  getTaxiQuotes,
  type Nearby,
  type Point,
  type Ride,
  type TaxiOption,
} from './ride-api.ts';
import { searchPlaces, type Place } from './places-api.ts';

export type LocationState = 'idle' | 'asking' | 'on' | 'denied' | 'unavailable';

/** The phone's position. Asks only when `request` is called, unless permission was already given. */
export function useLocation(): {
  position: Point | null;
  state: LocationState;
  request: () => void;
} {
  const [position, setPosition] = useState<Point | null>(null);
  const [state, setState] = useState<LocationState>('idle');
  const watch = useRef<number | null>(null);

  const request = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setState('unavailable');
      return;
    }
    if (watch.current !== null) return;
    setState('asking');
    watch.current = navigator.geolocation.watchPosition(
      (p) => {
        setPosition({ lat: p.coords.latitude, lng: p.coords.longitude });
        setState('on');
      },
      (error) => {
        setState(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable');
        if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
        watch.current = null;
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
  }, []);

  useEffect(() => {
    // Start quietly if the person already allowed it; never trigger a prompt on page load.
    if (typeof navigator !== 'undefined' && 'permissions' in navigator) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((status) => {
          if (status.state === 'granted') request();
        })
        .catch(() => undefined);
    }
    return () => {
      if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
      watch.current = null;
    };
  }, [request]);

  return { position, state, request };
}

/** Results for what has been typed, after a short pause, dropping any answer that is out of date. */
export function usePlaceSearch(
  query: string,
  near: Point | null,
): { places: Place[]; busy: boolean } {
  const [places, setPlaces] = useState<Place[]>([]);
  const [busy, setBusy] = useState(false);
  const lat = near?.lat;
  const lng = near?.lng;

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setBusy(true);
      searchPlaces(
        q,
        lat === undefined || lng === undefined ? null : { lat, lng },
        controller.signal,
      )
        .then((found) => {
          setPlaces(found);
          setBusy(false);
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'AbortError') return;
          setPlaces([]);
          setBusy(false);
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, lat, lng]);

  const typed = query.trim().length >= 2;
  return { places: typed ? places : [], busy: typed && busy };
}

/** Cars near a point, refreshed every few seconds while the page is open and visible. */
export function useNearby(centre: Point): Nearby | null {
  const [nearby, setNearby] = useState<Nearby | null>(null);
  // Round so a drifting GPS fix does not restart the polling every second.
  const lat = Math.round(centre.lat * 500) / 500;
  const lng = Math.round(centre.lng * 500) / 500;

  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    const load = (): void => {
      if (document.visibilityState === 'hidden') return;
      getNearby({ lat, lng }, controller.signal)
        .then((n) => {
          if (alive) setNearby(n);
        })
        .catch(() => undefined);
    };
    load();
    const timer = setInterval(load, 5_000);
    return () => {
      alive = false;
      controller.abort();
      clearInterval(timer);
    };
  }, [lat, lng]);

  return nearby;
}

export function useQuotes(
  pickup: Point | null,
  dropoff: Point | null,
  passengers: number,
): { options: TaxiOption[] | null; failed: string | null } {
  const key =
    pickup === null || dropoff === null
      ? ''
      : `${String(pickup.lat)},${String(pickup.lng)}>${String(dropoff.lat)},${String(dropoff.lng)}|${String(passengers)}`;
  // Each answer is filed under the trip it was asked for, so an old answer is never shown for a new trip.
  const [answer, setAnswer] = useState<{
    key: string;
    options: TaxiOption[] | null;
    failed: string | null;
  } | null>(null);

  useEffect(() => {
    if (key === '' || pickup === null || dropoff === null) return;
    const controller = new AbortController();
    getTaxiQuotes(pickup, dropoff, passengers, controller.signal)
      .then((options) => {
        setAnswer({ key, options, failed: null });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setAnswer({
          key,
          options: null,
          failed: error instanceof Error ? error.message : 'Could not price this trip',
        });
      });
    return () => {
      controller.abort();
    };
    // `key` stands for pickup, dropoff and passengers.
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  return answer !== null && answer.key === key
    ? { options: answer.options, failed: answer.failed }
    : { options: null, failed: null };
}

const ACTIVE = new Set(['requested', 'accepted', 'arrived', 'in_progress']);

/** The ride this person is in, kept fresh every few seconds while it is under way. */
export function useActiveRide(enabled: boolean): {
  ride: Ride | null;
  loaded: boolean;
  set: (ride: Ride | null) => void;
} {
  const [ride, setRide] = useState<Ride | null>(null);
  const [loaded, setLoaded] = useState(false);
  const id = ride?.id ?? null;
  const live = ride !== null && ACTIVE.has(ride.status);

  useEffect(() => {
    if (!enabled) return;
    currentRide()
      .then((r) => {
        setRide(r);
        setLoaded(true);
      })
      .catch(() => {
        setLoaded(true);
      });
  }, [enabled]);

  useEffect(() => {
    if (id === null || !live) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      getRide(id)
        .then(setRide)
        .catch(() => undefined);
    }, 3_000);
    return () => {
      clearInterval(timer);
    };
  }, [id, live]);

  return { ride, loaded, set: setRide };
}
