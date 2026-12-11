import type { Metadata } from 'next';
import { Button } from '@/components/button';
import { DriverCard } from '@/components/driver-card';
import { RidePin } from '@/components/ride-pin';
import { ZoneSticker } from '@/components/zone-sticker';
import { zonesInOrder } from '@/lib/bus-search';
import { busNetwork } from '@/lib/network';

export const metadata: Metadata = {
  title: 'Design system',
  robots: { index: false },
};

const COLOURS = [
  ['glass', 'Page background', 'bg-glass'],
  ['tint', 'Windscreen tint, panels', 'bg-tint'],
  ['line', 'Dividers and field edges', 'bg-line'],
  ['muted', 'Secondary text', 'bg-muted'],
  ['asphalt', 'Text', 'bg-asphalt'],
  ['forest', 'Actions and the sun strip', 'bg-forest'],
  ['alert', 'Safety and errors only', 'bg-alert'],
] as const;

const TYPE = [
  ['text-4xl', 'Where to?', 'condensed font-black'],
  ['text-3xl', 'EC$4.50', 'condensed font-extrabold'],
  ['text-2xl', '3 buses go there', 'condensed font-extrabold'],
  ['text-xl', 'Section heading', 'font-semibold'],
  ['text-lg', 'Driver name', 'font-semibold'],
  ['text-base', 'Body text for reading at arm’s length in the sun.', ''],
  ['text-sm', 'Notes and labels', 'text-muted'],
] as const;

/**
 * The component reference for reviewers, standing in for a Figma file. The ride examples use
 * made-up details because rides need a signed-in rider; they are not real people or cars.
 */
export default function DesignPage() {
  const zones = zonesInOrder(busNetwork());
  const first = zones[0];
  return (
    <div className="grid gap-12 pt-4">
      <div className="grid gap-2">
        <h1 className="condensed text-4xl font-black">Design system</h1>
        <p className="max-w-[60ch] text-muted">
          Tokens and components for Windscreen. The reasoning is in apps/web/DESIGN.md.
        </p>
      </div>

      <section aria-labelledby="stickers" className="grid gap-4">
        <h2 id="stickers" className="text-xl font-semibold">
          Zone stickers
        </h2>
        <p className="max-w-[60ch]">
          The only strong colours in the app. They come from the bus data, so a new zone needs no
          design change.
        </p>
        <div className="flex flex-wrap gap-4">
          {zones.map((zone) => (
            <ZoneSticker key={zone.id} zone={zone} />
          ))}
        </div>
        {first !== undefined && (
          <div className="flex items-center gap-4">
            <ZoneSticker zone={first} code="1C" size="sm" />
            <ZoneSticker zone={first} code="1C" size="md" />
            <ZoneSticker zone={first} code="1C" size="lg" />
          </div>
        )}
      </section>

      <section aria-labelledby="colour" className="grid gap-4">
        <h2 id="colour" className="text-xl font-semibold">
          Interface colours
        </h2>
        <ul className="grid gap-2">
          {COLOURS.map(([name, use, swatch]) => (
            <li key={name} className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className={`h-10 w-10 rounded-sticker ring-1 ring-line ${swatch}`}
              />
              <span className="font-semibold">{name}</span>
              <span className="text-muted">{use}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="type" className="grid gap-4">
        <h2 id="type" className="text-xl font-semibold">
          Type
        </h2>
        <p className="max-w-[60ch]">
          Archivo in two widths: condensed and heavy for what is read at a glance, normal width for
          reading. Scale ratio 1.25 from 17px.
        </p>
        <ul className="grid gap-3">
          {TYPE.map(([size, sample, style]) => (
            <li key={size} className="grid gap-0.5">
              <span className="text-sm text-muted">{size}</span>
              <span className={`${size} ${style}`}>{sample}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="actions" className="grid gap-4">
        <h2 id="actions" className="text-xl font-semibold">
          Buttons
        </h2>
        <div className="flex flex-wrap gap-3">
          <Button>Find buses</Button>
          <Button variant="quiet">Share trip</Button>
          <Button variant="danger">Cancel ride</Button>
        </div>
      </section>

      <section aria-labelledby="ride" className="grid gap-4">
        <h2 id="ride" className="text-xl font-semibold">
          During a ride
        </h2>
        <DriverCard
          status="Arriving in 4 minutes"
          firstName="Sample driver"
          vehicle={{ colour: 'Silver', make: 'Toyota', model: 'Noah' }}
          plate="H 0000"
        />
        <RidePin pin="4071" />
      </section>
    </div>
  );
}
