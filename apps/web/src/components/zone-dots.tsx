import type { BusZone } from '@windscreen/domain';

/** Tiny zone stickers: which colours of bus name a place. Decorative; the text says it too. */
export function ZoneDots({ zones, max = 5 }: { zones: readonly BusZone[]; max?: number }) {
  const shown = zones.slice(0, max);
  return (
    <span className="flex shrink-0 items-center gap-0.5" title={`${String(zones.length)} zones`}>
      <span className="sr-only">
        Zones {zones.map((z) => z.name.replace(/\s*\(.*\)$/, '')).join(', ')}
      </span>
      {shown.map((zone) => (
        <span
          key={zone.id}
          aria-hidden
          className="size-3.5 rounded-[3px] shadow-[0_0_0_1px_var(--color-edge)]"
          style={{ backgroundColor: zone.colourHex }}
        />
      ))}
      {zones.length > max ? (
        <span aria-hidden className="ml-0.5 text-xs font-semibold text-muted">
          +{String(zones.length - max)}
        </span>
      ) : null}
    </span>
  );
}
