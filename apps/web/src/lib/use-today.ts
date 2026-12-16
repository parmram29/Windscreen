'use client';

import { grenadaDate } from '@windscreen/domain';
import { useSyncExternalStore } from 'react';

const subscribe = (): (() => void) => () => undefined;

/**
 * Today's date in Grenada (YYYY-MM-DD). Empty on the server and during hydration, so the
 * prerendered page never bakes in the day it was built.
 */
export function useToday(): string {
  return useSyncExternalStore(
    subscribe,
    () => grenadaDate(new Date()),
    () => '',
  );
}
