import type { ReactNode } from 'react';
import type { BusZone } from '@windscreen/domain';
import { ZoneSticker } from './zone-sticker';

interface WindscreenPanelProps {
  readonly title: string;
  /** Zones of the buses found; their stickers sit where a real bus carries one. */
  readonly zones: readonly BusZone[];
  readonly children: ReactNode;
}

/**
 * The search panel, drawn as a bus windscreen: a dark sun strip across the top and the zone
 * sticker in the top left corner, where every Grenadian bus shows it.
 */
export function WindscreenPanel({ title, zones, children }: WindscreenPanelProps) {
  return (
    <section
      aria-labelledby="panel-title"
      className="overflow-hidden rounded-b-[var(--radius-screen-bottom)] rounded-t-[var(--radius-screen-top)] border border-line bg-tint"
    >
      <div className="bg-forest px-5 pt-6 pb-4">
        <h1 id="panel-title" className="condensed text-4xl font-black text-on-forest">
          {title}
        </h1>
      </div>
      <div className="grid gap-5 px-5 pt-4 pb-5">
        <div className="flex min-h-16 items-center gap-3">
          {zones.length === 0 ? (
            <span
              aria-hidden="true"
              className="condensed flex h-16 min-w-20 items-center justify-center rounded-sticker border-2 border-dashed border-line text-3xl font-extrabold text-muted"
            >
              ?
            </span>
          ) : (
            zones.map((zone) => <ZoneSticker key={zone.id} zone={zone} size="lg" />)
          )}
          <p className="max-w-[22ch] text-sm text-muted">
            {zones.length === 0
              ? 'Your bus’s zone sticker shows here.'
              : zones.length === 1
                ? 'Look for this sticker at the top left of the windscreen.'
                : 'Any of these stickers, at the top left of the windscreen.'}
          </p>
        </div>
        {children}
      </div>
    </section>
  );
}
