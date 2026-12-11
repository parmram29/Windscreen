import { format, originTerminal, type BusRoute } from '@windscreen/domain';
import type { Metadata } from 'next';
import { stickerLabel, ZoneSticker } from '@/components/zone-sticker';
import { loadNetwork } from '@/lib/bus-data';

export const metadata: Metadata = {
  title: 'Bus routes and fares',
  description: 'Every zone bus route in Grenada and Carriacou, with its zone colour and fare.',
};

export default function RoutesPage() {
  const network = loadNetwork();
  const zones = [...network.zones.values()];
  const byZone = (zoneId: string): BusRoute[] => network.routes.filter((r) => r.zoneId === zoneId);

  return (
    <main className="mx-auto w-full max-w-3xl space-y-8 px-4 py-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Bus routes and fares</h1>
        <p className="text-lg text-muted">
          {String(network.routes.length)} routes in {String(zones.length)} zones. Fares are the
          adult cash fare from {network.faresEffectiveFrom}; Sundays and public holidays cost
          EC$1.00 more.
        </p>
      </div>

      <nav aria-label="Zones">
        <ul className="flex flex-wrap gap-2">
          {zones.map((zone) => (
            <li key={zone.id}>
              <a
                href={`#${zone.id}`}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-3 text-sm font-medium"
              >
                <span
                  aria-hidden
                  className="h-4 w-4 rounded-full border border-black/30"
                  style={{ backgroundColor: zone.colourHex }}
                />
                {zone.name}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {zones.map((zone) => (
        <section
          key={zone.id}
          id={zone.id}
          aria-labelledby={`${zone.id}-h`}
          className="scroll-mt-4"
        >
          <h2 id={`${zone.id}-h`} className="text-xl font-bold">
            {zone.name}
          </h2>
          <p className="mb-3 text-sm text-muted">{stickerLabel(zone)}</p>
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
            {byZone(zone.id).map((route) => {
              const terminal = originTerminal(route, network.terminals);
              return (
                <li key={route.id} className="flex items-center gap-4 p-4">
                  <ZoneSticker route={route} zone={zone} />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{route.longName}</p>
                    {terminal !== null ? (
                      <p className="text-sm text-muted">From {terminal.name}</p>
                    ) : null}
                  </div>
                  <p className="font-bold tabular-nums">{format(route.adultFare)}</p>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </main>
  );
}
