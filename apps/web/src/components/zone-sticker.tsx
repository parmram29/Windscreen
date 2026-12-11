import type { BusZone } from '@windscreen/domain';

interface ZoneStickerProps {
  readonly zone: BusZone;
  /** The route code printed on the sticker; without one, the zone number is shown. */
  readonly code?: string;
  readonly size?: 'sm' | 'md' | 'lg';
}

const SIZES = {
  sm: 'min-w-9 h-7 px-1.5 text-sm',
  md: 'min-w-14 h-11 px-2 text-xl',
  lg: 'min-w-20 h-16 px-3 text-3xl',
} as const;

/**
 * A bus's zone sticker. Every Grenadian bus carries its zone colour on a sticker at the top left
 * of the windscreen, so this is the one thing a rider matches against the bus they flag down.
 * The white edge and hairline keep the white and yellow stickers visible on a light screen.
 */
export function ZoneSticker({ zone, code, size = 'md' }: ZoneStickerProps) {
  const text = code ?? zone.id.replace(/^zone-/, '');
  return (
    <span
      role="img"
      aria-label={`${zone.name}, ${zone.stickerColour.toLowerCase()} sticker${code === undefined ? '' : `, route ${code}`}`}
      className={`condensed tabular inline-flex shrink-0 items-center justify-center rounded-sticker font-extrabold leading-none shadow-[0_0_0_2px_#fff,0_0_0_3px_var(--color-line)] ${SIZES[size]}`}
      style={{ backgroundColor: zone.colourHex, color: zone.textHex }}
    >
      {text}
    </span>
  );
}
