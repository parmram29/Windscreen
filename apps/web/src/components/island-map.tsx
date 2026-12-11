'use client';

import Link from 'next/link';
import { PARISHES } from '@/lib/island-map.generated';
import { straightLineKm, type TerminalSummary } from '@/lib/terminals';

const mainland = PARISHES.filter((p) => p.name !== 'Southern Grenadine Islands');
const islands = PARISHES.filter((p) => p.name === 'Southern Grenadine Islands');
/** Grenada fills the left of the frame; the northern islands are moved into the empty corner. */
const VIEW = { x: 0, y: 205, w: 360, h: 365 } as const;
const INSET = { dx: -68, dy: 460 } as const;

function Land({ parishes }: { parishes: typeof PARISHES }) {
  return (
    <>
      {parishes.map((p) => (
        <path
          key={`halo-${p.name}`}
          d={p.d}
          fill="none"
          stroke="var(--color-ink)"
          strokeOpacity="0.07"
          strokeWidth="9"
          strokeLinejoin="round"
        />
      ))}
      {parishes.map((p) => (
        <path
          key={p.name}
          d={p.d}
          fill="var(--color-land)"
          stroke="var(--color-salt)"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      ))}
    </>
  );
}

export interface MapMark {
  readonly terminalId: string;
  /** Colour of the bus that serves this terminal in the current search. */
  readonly colour: string;
  /** What the rider does here, when the search names this terminal's town. */
  readonly role?: 'You get on' | 'You get off' | 'Change here';
}

interface IslandMapProps {
  readonly terminals: readonly TerminalSummary[];
  readonly marks: readonly MapMark[];
  readonly selected: string | null;
  readonly onSelect: (id: string | null) => void;
}

/**
 * Grenada, Carriacou and Petite Martinique in true positions, with the three bus terminals. Route
 * lines are not drawn: the feed has no road shapes yet (see data/gtfs/SOURCES.md), and a line
 * between places we cannot locate would be invented. Parish outlines: geoBoundaries, CC BY 4.0.
 */
export function IslandMap({ terminals, marks, selected, onSelect }: IslandMapProps) {
  const active = terminals.find((t) => t.terminal.id === selected) ?? null;
  const pair = marks
    .map((m) => terminals.find((t) => t.terminal.id === m.terminalId))
    .filter((t): t is TerminalSummary => t !== undefined);
  const link = pair.length >= 2 ? [pair[0], pair[pair.length - 1]] : null;
  const markFor = (id: string): MapMark | undefined => marks.find((m) => m.terminalId === id);

  return (
    <figure>
      <svg
        viewBox={`${String(VIEW.x)} ${String(VIEW.y)} ${String(VIEW.w)} ${String(VIEW.h)}`}
        role="group"
        aria-label="Map of Grenada, Carriacou and Petite Martinique with the three bus terminals"
        className="h-auto w-full"
      >
        <g aria-hidden>
          <Land parishes={mainland} />
          {mainland
            .filter((p) => !terminals.some((t) => Math.hypot(t.x - p.cx, t.y - p.cy) < 85))
            .map((p) => (
              <text
                key={`label-${p.name}`}
                x={p.cx}
                y={p.cy}
                textAnchor="middle"
                className="fill-ink/45 text-[8px]"
              >
                {p.name.replace('Saint ', 'St ')}
              </text>
            ))}
          {/* Carriacou and Petite Martinique lie about 40 km north. They are drawn here, moved
              close, so the map can stay large; the label says so. */}
          <g transform={`translate(${String(INSET.dx)} ${String(INSET.dy)})`}>
            <Land parishes={islands} />
          </g>
          <text x="296" y="548" textAnchor="middle" className="fill-ink/60 text-[9px]">
            Carriacou and Petite Martinique
          </text>
          <text x="296" y="558" textAnchor="middle" className="fill-ink/60 text-[9px]">
            (moved closer; about 40 km north)
          </text>
        </g>

        {link === null || link[0] === undefined || link[1] === undefined ? null : (
          <line
            x1={link[0].x}
            y1={link[0].y}
            x2={link[1].x}
            y2={link[1].y}
            stroke="var(--color-ink)"
            strokeWidth="2"
            strokeDasharray="2 6"
            strokeLinecap="round"
            aria-hidden
          />
        )}

        {terminals.map((t) => {
          const mark = markFor(t.terminal.id);
          const isSelected = selected === t.terminal.id;
          const colour = mark?.colour ?? 'var(--color-ink)';
          const town = t.terminal.name.replace(' Bus Terminal', '');
          return (
            <g
              key={t.terminal.id}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              aria-label={`${t.terminal.name}. ${String(t.routeCount)} routes in ${String(t.zones.length)} zones.${mark?.role === undefined ? '' : ` ${mark.role} here.`}`}
              onClick={() => {
                onSelect(isSelected ? null : t.terminal.id);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelect(isSelected ? null : t.terminal.id);
                }
              }}
              className="cursor-pointer outline-none [&:focus-visible_.focus]:opacity-100"
            >
              <circle cx={t.x} cy={t.y} r="22" fill="transparent" />
              {mark === undefined ? null : (
                <circle
                  cx={t.x}
                  cy={t.y}
                  r="15"
                  fill={colour}
                  fillOpacity="0.35"
                  className="animate-pulse-once"
                />
              )}
              <circle
                className="focus opacity-0"
                cx={t.x}
                cy={t.y}
                r="13"
                fill="none"
                stroke="var(--color-ink)"
                strokeWidth="2"
                strokeDasharray="3 3"
              />
              <circle
                cx={t.x}
                cy={t.y}
                r={isSelected ? 8 : 6.5}
                fill={mark === undefined ? 'var(--color-salt)' : colour}
                stroke="var(--color-ink)"
                strokeWidth="2.5"
              />
              <text x={t.x + 15} y={t.y - 1} className="fill-ink text-[13px] font-semibold">
                {town}
              </text>
              <text x={t.x + 15} y={t.y + 13} className="fill-ink/70 text-[10px]">
                {mark?.role ?? `${String(t.routeCount)} routes`}
              </text>
            </g>
          );
        })}
      </svg>

      <figcaption className="mt-2 min-h-24 max-w-[22rem]">
        {link?.[0] !== undefined && link[1] !== undefined ? (
          <p className="animate-settle text-sm text-muted">
            About {String(Math.round(straightLineKm(link[0].terminal, link[1].terminal)))} km apart
            in a straight line. The road is longer.
          </p>
        ) : active === null ? (
          <p className="text-muted">
            Every route starts or ends at one of three terminals. Tap one to see which buses use it.
          </p>
        ) : (
          <div className="animate-settle grid gap-2">
            <p className="font-semibold">{active.terminal.name}</p>
            <ul className="flex flex-wrap gap-1.5" aria-label="Zones that use this terminal">
              {active.zones.map((zone) => (
                <li
                  key={zone.id}
                  title={`${zone.name}, ${zone.stickerColour.toLowerCase()}`}
                  className="grid h-8 min-w-8 place-items-center rounded-[3px] px-1 text-sm font-bold shadow-[0_0_0_1px_var(--color-edge)]"
                  style={{ backgroundColor: zone.colourHex, color: zone.textHex }}
                >
                  {zone.id.replace(/^zone-/, '')}
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted">
              {String(active.routeCount)} routes in {String(active.zones.length)} zones.{' '}
              <Link href="/zones" className="font-semibold text-ink underline underline-offset-4">
                See all routes
              </Link>
            </p>
          </div>
        )}
      </figcaption>
    </figure>
  );
}
