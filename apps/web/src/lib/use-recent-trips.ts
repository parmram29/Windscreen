'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { addRecent, parseRecent, type Trip } from './recent-trips';

const KEY = 'windscreen.recent-trips';
const CHANGED = 'windscreen:recent-trips';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

/** Recent searches, kept on this device only. Storage can be blocked, so every access is guarded. */
export function useRecentTrips(): { trips: Trip[]; remember: (trip: Trip) => void } {
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return window.localStorage.getItem(KEY);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const trips = useMemo(() => parseRecent(raw), [raw]);
  const remember = (trip: Trip): void => {
    try {
      window.localStorage.setItem(
        KEY,
        JSON.stringify(addRecent(parseRecent(window.localStorage.getItem(KEY)), trip)),
      );
      window.dispatchEvent(new Event(CHANGED));
    } catch {
      // Private browsing or a full disk: recents are a convenience, so carry on without them.
    }
  };
  return { trips, remember };
}
