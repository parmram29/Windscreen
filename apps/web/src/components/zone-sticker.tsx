import type { BusRoute, BusZone } from '@windscreen/domain';

/** The route code on its zone colour, like the sticker on a bus windscreen. */
export function ZoneSticker({ route, zone }: { route: BusRoute; zone: BusZone }) {
  return (
    <span
      className="inline-flex min-w-14 items-center justify-center rounded-lg border border-black/20 px-3 py-2 text-xl font-bold tabular-nums"
      style={{ backgroundColor: zone.colourHex, color: zone.textHex }}
      aria-label={`Route ${route.code}, ${stickerLabel(zone)}`}
    >
      {route.code}
    </span>
  );
}

export function stickerLabel(zone: BusZone): string {
  return /not yet/i.test(zone.stickerColour)
    ? `${zone.name}, sticker colour not confirmed yet`
    : `${zone.name}, ${zone.stickerColour.toLowerCase()} sticker`;
}
