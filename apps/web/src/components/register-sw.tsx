'use client';

import { useEffect } from 'react';

/** Registers the offline worker in production only, so development always shows fresh code. */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Offline support is an extra. The app works the same without it.
    });
  }, []);
  return null;
}
