'use client';

import { googleEnabled } from '@/lib/google-maps';
import { GoogleRideMap } from './google-ride-map';
import { RideMap, type RideMapProps } from './ride-map';

/**
 * The Taxi apps' map. Search and map come from the same provider (Google's terms do not allow its
 * places on another company's map), so this picks the map to match the search in `usePlaceSearch`.
 */
export function TaxiMap(props: RideMapProps) {
  return googleEnabled ? <GoogleRideMap {...props} /> : <RideMap {...props} />;
}
