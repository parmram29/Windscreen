import type { BusResult } from '@/lib/bus-search';
import { zoneLabel } from '@/lib/bus-search';
import { ZoneSticker } from './zone-sticker';

interface BusResultsProps {
  readonly results: readonly BusResult[];
}

/** Buses for the trip, cheapest first. Each row leads with the sticker the rider looks for. */
export function BusResults({ results }: BusResultsProps) {
  const surcharge = results.some((r) => r.hasSurcharge);
  const estimate = results.some((r) => r.isEstimate);
  return (
    <section aria-labelledby="bus-heading" className="grid gap-3">
      <h2 id="bus-heading" className="condensed text-2xl font-extrabold">
        {results.length === 1 ? '1 bus goes there' : `${String(results.length)} buses go there`}
      </h2>
      <ul className="divide-y divide-line border-y border-line">
        {results.map((result) => (
          <li key={result.route.id} className="flex gap-4 py-4">
            <ZoneSticker zone={result.zone} code={result.route.code} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{result.route.longName}</p>
              <p className="text-sm text-muted">
                {zoneLabel(result.zone)}, {result.zone.stickerColour.toLowerCase()} sticker
                {result.terminalName === null ? '' : `. Leaves ${result.terminalName}.`}
              </p>
            </div>
            <p className="condensed tabular text-xl font-extrabold whitespace-nowrap">
              {result.fare}
            </p>
          </li>
        ))}
      </ul>
      <div className="grid gap-1 text-sm text-muted">
        <p>Fares are adult cash fares, paid on the bus.</p>
        {surcharge && <p>Today is a Sunday, so each fare includes the EC$1.00 Sunday charge.</p>}
        {estimate && (
          <p>These are the fares from 1 January 2027. Until then you may pay up to EC$1.00 less.</p>
        )}
        <p>Buses are matched by the places their route names and may pass them in another order.</p>
      </div>
    </section>
  );
}
