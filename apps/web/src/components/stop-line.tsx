import type { Stop } from '@/lib/journey';

/**
 * A route as a line of stops, drawn in the band's own text colour so it works on every zone
 * colour. Across the band on a wide screen, down it on a phone. The ride is solid; the rest of
 * the route is faint. Names only: the feed has no coordinates yet.
 */
export function StopLine({ stops }: { stops: readonly Stop[] }) {
  const board = stops.findIndex((s) => s.isBoard);
  const alight = stops.findIndex((s) => s.isAlight);
  const from = board === -1 ? 0 : board;
  const to = alight === -1 ? stops.length - 1 : alight;
  const inRide = (i: number): boolean => i >= from && i <= to;
  const note = (s: Stop): string | null =>
    s.isBoard ? 'You get on' : s.isAlight ? (board === -1 ? 'Your stop' : 'You get off') : null;

  return (
    <>
      {/* Phone: down the band. */}
      <ol className="md:hidden">
        {stops.map((stop, i) => (
          <li key={stop.name} className="relative min-h-12 pl-10">
            {i < stops.length - 1 ? (
              <span
                aria-hidden
                className="absolute top-1/2 left-[13px] h-full w-[5px] bg-current"
                style={{ opacity: i >= from && i < to ? 1 : 0.28 }}
              />
            ) : null}
            <span
              aria-hidden
              className={`absolute top-1/2 left-[15.5px] -translate-x-1/2 -translate-y-1/2 rounded-full border-current bg-[var(--bg)] ${stop.isBoard || stop.isAlight ? 'size-7 border-[8px]' : 'size-4 border-[4px]'}`}
              style={{ opacity: inRide(i) ? 1 : 0.4 }}
            />
            <span
              className={`flex min-h-12 flex-col justify-center ${note(stop) === null ? '' : 'font-bold'}`}
              style={{ opacity: inRide(i) ? 1 : 0.7 }}
            >
              {stop.name}
              {note(stop) === null ? null : (
                <span className="text-sm font-normal">{note(stop)}</span>
              )}
            </span>
          </li>
        ))}
      </ol>
      {/* Wide: along the band. */}
      <ol className="hidden md:flex">
        {stops.map((stop, i) => (
          <li key={stop.name} className="relative min-w-0 flex-1 pt-10 pr-3">
            {i < stops.length - 1 ? (
              <span
                aria-hidden
                className="absolute top-[14px] left-0 h-[5px] w-full bg-current"
                style={{ opacity: i >= from && i < to ? 1 : 0.28 }}
              />
            ) : null}
            <span
              aria-hidden
              className={`absolute left-0 -translate-y-1/2 rounded-full border-current bg-[var(--bg)] ${stop.isBoard || stop.isAlight ? 'top-[16.5px] size-8 border-[9px]' : 'top-[16.5px] size-5 border-[5px]'}`}
              style={{ opacity: inRide(i) ? 1 : 0.4 }}
            />
            <span
              className="block font-bold leading-tight"
              style={{ opacity: inRide(i) ? 1 : 0.7 }}
            >
              {stop.name}
            </span>
            {note(stop) === null ? null : <span className="block text-sm">{note(stop)}</span>}
          </li>
        ))}
      </ol>
    </>
  );
}
