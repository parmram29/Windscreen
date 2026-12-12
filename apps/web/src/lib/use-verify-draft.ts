'use client';

import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { EMPTY_VERIFY, parseVerifyForm, type VerifyForm } from './verification-form';

const KEY = 'windscreen.driver-draft.v1';
const CHANGED = 'windscreen:driver-draft';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

/**
 * The typed details of a driver's application, kept on this device only so a reload does not lose
 * them. Photos are never stored. If storage is blocked the form still works for this visit.
 */
export function useVerifyDraft(): {
  form: VerifyForm;
  update: (next: VerifyForm) => void;
  clear: () => void;
} {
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
  const [local, setLocal] = useState<VerifyForm | null>(null);
  const stored = useMemo(() => parseVerifyForm(raw), [raw]);

  const write = useCallback((next: VerifyForm | null): void => {
    setLocal(next ?? EMPTY_VERIFY);
    try {
      if (next === null) window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(CHANGED));
    } catch {
      // Private browsing or a full disk: the form keeps working until the page is closed.
    }
  }, []);

  return {
    form: local ?? stored ?? EMPTY_VERIFY,
    update: write,
    clear: () => {
      write(null);
    },
  };
}
