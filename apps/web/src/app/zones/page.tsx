import type { Metadata } from 'next';
import { ZoneSticker } from '@/components/zone-sticker';
import { zoneLabel, zonesInOrder } from '@/lib/bus-search';
import { busNetwork } from '@/lib/network';
import { format } from '@windscreen/domain';

export const metadata: Metadata = { title: 'Zones and fares' };

/** Every route by zone, with its sticker and adult fare, straight from the GTFS feed. */
export default function ZonesPage() {
  const network = busNetwork();
  return (
    <div className="grid gap-8 pt-4">
      <div className="grid gap-2">
        <h1 className="condensed text-4xl font-black">Zones and fares</h1>
        <p className="max-w-[60ch] text-muted">
          Each bus shows its zone colour on a sticker at the top left of the windscreen. Fares are
          adult cash fares from 1 January 2027, and EC$1.00 more on Sundays and public holidays.
        </p>
      </div>
      {zonesInOrder(network).map((zone) => {
        const routes = network.routes.filter((route) => route.zoneId === zone.id);
        return (
          <section key={zone.id} aria-labelledby={zone.id} className="grid gap-3">
            <div className="flex items-center gap-3">
              <ZoneSticker zone={zone} />
              <h2 id={zone.id} className="condensed text-2xl font-extrabold">
                {zoneLabel(zone)}
                <span className="ml-2 text-lg font-semibold text-muted">{zone.stickerColour}</span>
              </h2>
            </div>
            <ul className="divide-y divide-line border-y border-line">
              {routes.map((route) => (
                <li key={route.id} className="flex items-baseline gap-3 py-3">
                  <span className="condensed tabular w-12 shrink-0 text-lg font-extrabold">
                    {route.code}
                  </span>
                  <span className="min-w-0 flex-1">{route.longName}</span>
                  <span className="tabular whitespace-nowrap">{format(route.adultFare)}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <p className="text-sm text-muted">
        Feed version {network.feedVersion}. Sticker colours are this app’s rendering of the colour
        names in the Transport Commission’s fare schedule, not official colour values.
      </p>
    </div>
  );
}
