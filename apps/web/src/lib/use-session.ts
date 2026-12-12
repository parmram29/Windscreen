'use client';

import { useSyncExternalStore } from 'react';

export interface SessionUser {
  readonly name: string;
  readonly email: string;
  /** Roles from the identity provider: rider, driver or admin. Display only; the API decides. */
  readonly roles: readonly string[];
}

export type Session =
  | { readonly status: 'loading' }
  /** `configured` is false when the site has no sign-in provider set up yet. */
  | { readonly status: 'anonymous'; readonly configured: boolean }
  | { readonly status: 'signed-in'; readonly user: SessionUser };

const LOADING: Session = { status: 'loading' };
let state: Session = LOADING;
let started = false;
const listeners = new Set<() => void>();

function set(next: Session): void {
  state = next;
  listeners.forEach((listener) => {
    listener();
  });
}

function parse(data: unknown): Session {
  if (typeof data !== 'object' || data === null) return { status: 'anonymous', configured: false };
  const d = data as Record<string, unknown>;
  const user = d['user'];
  if (d['signedIn'] === true && typeof user === 'object' && user !== null) {
    const u = user as Record<string, unknown>;
    const roles = Array.isArray(u['roles']) ? u['roles'].filter((r) => typeof r === 'string') : [];
    return {
      status: 'signed-in',
      user: {
        name: typeof u['name'] === 'string' ? u['name'] : '',
        email: typeof u['email'] === 'string' ? u['email'] : '',
        roles,
      },
    };
  }
  return { status: 'anonymous', configured: d['configured'] === true };
}

/** Asks the web server who is signed in. Safe to call again after signing in or out. */
export function refreshSession(): void {
  fetch('/auth/me', { credentials: 'same-origin', cache: 'no-store' })
    .then((response) => response.json() as Promise<unknown>)
    .then((data) => {
      set(parse(data));
    })
    .catch(() => {
      set({ status: 'anonymous', configured: false });
    });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!started) {
    started = true;
    refreshSession();
  }
  return () => {
    listeners.delete(listener);
  };
}

/** Who is signed in, shared by every component on the page. The server never sends tokens here. */
export function useSession(): Session {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => LOADING,
  );
}

/** Where to send someone to sign in or create an account, coming back to `returnTo` afterwards. */
export function signInHref(
  options: { signUp?: boolean; role?: 'rider' | 'driver'; returnTo?: string } = {},
): string {
  const query = new URLSearchParams();
  if (options.signUp === true) query.set('mode', 'signup');
  if (options.role !== undefined) query.set('role', options.role);
  if (options.returnTo !== undefined) query.set('returnTo', options.returnTo);
  const text = query.toString();
  return text === '' ? '/auth/sign-in' : `/auth/sign-in?${text}`;
}
