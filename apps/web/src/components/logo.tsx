/**
 * The mark is a bus windscreen: the place a Grenadian bus carries its zone sticker. The round
 * sticker sits in the top left corner, where it does on the bus, and takes the colour of the zone
 * the page is showing (--zone, set by the search). A wiper sweeps across the glass.
 */
export function Logo({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 48" aria-hidden className={className} fill="none">
      <path
        d="M9 41 L3 14 Q2 6 10 6 L54 6 Q62 6 61 14 L55 41 Q54 44 51 44 L13 44 Q10 44 9 41 Z"
        fill="currentColor"
      />
      <path
        d="M17 37 Q32 16 48 35"
        stroke="var(--color-salt)"
        strokeOpacity=".28"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M29 38 L45 19" stroke="var(--color-salt)" strokeWidth="3.5" strokeLinecap="round" />
      <circle
        cx="16"
        cy="15"
        r="6"
        stroke="var(--color-salt)"
        strokeWidth="2"
        style={{ fill: 'var(--zone, #ffd700)', transition: 'fill 500ms' }}
      />
    </svg>
  );
}
