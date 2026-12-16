// Marker drawings shared by the OpenStreetMap and Google versions of the ride map.
export const INK = '#0d2538';

export const CAR = (colour: string): string =>
  `<svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true"><rect x="3" y="3" width="26" height="26" rx="4" fill="${colour}" stroke="#fff" stroke-width="2"/><path d="M8 19.5v-3.2l2.2-4.6c.3-.6.9-1 1.6-1h8.4c.7 0 1.3.4 1.6 1l2.2 4.6v3.2" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/><path d="M7 19.5h18v3H7z" fill="#fff"/><circle cx="11.5" cy="22.8" r="1.6" fill="#fff"/><circle cx="20.5" cy="22.8" r="1.6" fill="#fff"/></svg>`;
export const PICKUP = `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="#fff" stroke="${INK}" stroke-width="5"/></svg>`;
export const DROPOFF = `<svg viewBox="0 0 26 34" width="30" height="39" aria-hidden="true"><path d="M13 32C13 32 2 20 2 12a11 11 0 0 1 22 0c0 8-11 20-11 20z" fill="${INK}" stroke="#fff" stroke-width="2"/><circle cx="13" cy="12" r="4.2" fill="#fff"/></svg>`;
export const ME = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#1a73e8" fill-opacity=".2"/><circle cx="12" cy="12" r="5.5" fill="#1a73e8" stroke="#fff" stroke-width="2.5"/></svg>`;
