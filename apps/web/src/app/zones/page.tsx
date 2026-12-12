import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ZonesExplorer } from '@/components/zones-explorer';
import { busNetwork, gtfsFiles } from '@/lib/network';

export const metadata: Metadata = { title: 'Bus info: routes and fares' };

/** Every route by zone with its fare, straight from the GTFS feed. */
export default function ZonesPage() {
  const network = busNetwork();
  return (
    <div className="pt-8 pb-12">
      <div className="mx-auto grid max-w-6xl gap-3 px-5 pb-8">
        <h1 className="display text-4xl sm:text-5xl">Bus info: routes and fares</h1>
        <p className="max-w-[60ch] text-muted">
          Every bus has a coloured sticker at the top left of its windscreen. The colour tells you
          its zone. Pick a colour to see its routes. Fares are for adults, paid in cash, from 1
          January 2027, and EC$1.00 more on Sundays and public holidays.
        </p>
      </div>
      <Suspense fallback={<p className="mx-auto max-w-6xl px-5 text-muted">Loading routes…</p>}>
        <ZonesExplorer files={gtfsFiles()} />
      </Suspense>
      <p className="mx-auto max-w-6xl px-5 pt-8 text-sm text-muted">
        Feed version {network.feedVersion}. Sticker colours are this app’s rendering of the colour
        names in the Transport Commission’s fare schedule, not official colour values.
      </p>
    </div>
  );
}
