import type { BusZone } from '@windscreen/domain';
import type { Stop } from '@/lib/journey';

const OUTLINE = 'shadow-[0_0_0_1px_var(--color-ink)]';

/**
 * A route as a transit-style line of stops in the zone's own colour, with a fine ink outline so
 * the pale colours (white, yellow, pink) still show on paper. Down the page on a phone, across it
 * on a wide screen. Names only: the feed has no coordinates for places yet.
 */
export function StopLine({ stops, zone }: { stops: readonly Stop[]; zone: BusZone }) {
  const board = stops.findIndex((s) => s.isBoard);
  const alight = stops.findIndex((s) => s.isAlight);
  const from = board === -1 ? 0 : board;
  const to = alight === -1 ? stops.length - 1 : alight;
  const note = (s: Stop): string | null =>
    s.isBoard ? 'You get on' : s.isAlight ? (board === -1 ? 'Your stop' : 'You get off') : null;
  const segment = (i: number): boolean => i >= from && i < to;
  const colour = zone.colourHex;

  return (
    <>
      <ol className="md:hidden">
        {stops.map((stop, i) => {
          const mark = stop.isBoard || stop.isAlight;
          return (
            <li key={stop.name} className="relative min-h-11 pl-9">
              {i < stops.length - 1 ? (
                <span
                  aria-hidden
                  className={`absolute top-1/2 left-[9px] h-full w-[6px] ${segment(i) ? OUTLINE : 'bg-line'}`}
                  style={segment(i) ? { backgroundColor: colour } : undefined}
                />
              ) : null}
              <span
                aria-hidden
                className={`absolute top-1/2 left-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink ${mark ? 'size-5' : 'size-3 bg-salt'}`}
                style={
                  mark ? { backgroundColor: stop.isBoard ? colour : 'var(--color-ink)' } : undefined
                }
              />
              <span
                className={`flex min-h-11 flex-col justify-center ${mark ? 'font-semibold' : ''}`}
              >
                {stop.name}
                {note(stop) === null ? null : (
                  <span className="text-sm font-normal text-muted">{note(stop)}</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      <ol className="hidden md:flex">
        {stops.map((stop, i) => {
          const mark = stop.isBoard || stop.isAlight;
          return (
            <li key={stop.name} className="relative min-w-0 flex-1 pt-9 pr-3">
              {i < stops.length - 1 ? (
                <span
                  aria-hidden
                  className={`absolute top-[11px] left-0 h-[6px] w-full ${segment(i) ? OUTLINE : 'bg-line'}`}
                  style={segment(i) ? { backgroundColor: colour } : undefined}
                />
              ) : null}
              <span
                aria-hidden
                className={`absolute top-3.5 left-0 -translate-y-1/2 rounded-full border-2 border-ink ${mark ? 'size-5' : 'size-3 bg-salt'}`}
                style={
                  mark ? { backgroundColor: stop.isBoard ? colour : 'var(--color-ink)' } : undefined
                }
              />
              <span className={`block leading-tight ${mark ? 'font-semibold' : ''}`}>
                {stop.name}
              </span>
              {note(stop) === null ? null : (
                <span className="block text-sm text-muted">{note(stop)}</span>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
