'use client';

import {
  format,
  loadBusNetwork,
  positionOfPlace,
  samePlace,
  type GtfsFiles,
} from '@windscreen/domain';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fareDayFor, placeInfos, planJourney, resolvePlace, type DayMode } from '@/lib/journey';
import type { Trip } from '@/lib/recent-trips';
import { summariseTerminals } from '@/lib/terminals';
import { summariseZones } from '@/lib/zones';
import { useRecentTrips } from '@/lib/use-recent-trips';
import { useToday } from '@/lib/use-today';
import { shapeForRoute } from '@/lib/route-shapes';
import { LegRow } from './leg-row';
import { PlaceCombobox } from './place-combobox';
import { StickerPicker } from './sticker-picker';
import { StreetMap, type MapLine, type MapPoint } from './street-map';

const POPULAR: readonly (readonly [string, string])[] = [
  ["St. George's", 'Grand Anse'],
  ["St. George's", 'Gouyave'],
  ['Grenville', "St. George's"],
  ['Gouyave', 'Grenville'],
];

const DAYS: readonly { mode: DayMode; label: string }[] = [
  { mode: 'today', label: 'Today' },
  { mode: 'sunday', label: 'Sunday' },
  { mode: 'holiday', label: 'Holiday' },
];

/** The bus app's search: which zone bus to flag between two places, its sticker colour and fare. */
export function JourneyPlanner({ files }: { files: GtfsFiles }) {
  const basePath = '/bus';
  const network = useMemo(() => loadBusNetwork(files), [files]);
  const places = useMemo(() => placeInfos(network), [network]);
  const zoneList = useMemo(() => summariseZones(network), [network]);
  const terminals = useMemo(() => summariseTerminals(network), [network]);
  const today = useToday();
  const params = useSearchParams();

  const [fromText, setFromText] = useState(params.get('from') ?? '');
  const [toText, setToText] = useState(params.get('to') ?? '');
  const [mode, setMode] = useState<DayMode>('today');
  const [loadedLine, setLoadedLine] = useState<{ routeId: string; line: MapLine | null } | null>(
    null,
  );
  const { trips, remember } = useRecentTrips();
  const resultsRef = useRef<HTMLDivElement>(null);
  const picked = useRef(false);

  const from = resolvePlace(places, fromText);
  const to = resolvePlace(places, toText);
  const samePlaces = from !== null && to !== null && samePlace(from, to);

  // Keep the address in step with the search, so a result can be shared as a link.
  useEffect(() => {
    const next = new URLSearchParams();
    if (from !== null) next.set('from', from);
    if (to !== null) next.set('to', to);
    const query = next.toString();
    window.history.replaceState(null, '', query === '' ? basePath : `${basePath}?${query}`);
  }, [from, to, basePath]);

  const journey = useMemo(
    () =>
      to === null || samePlaces || today === ''
        ? null
        : planJourney(network, from, to, fareDayFor(mode, today)),
    [network, from, to, samePlaces, mode, today],
  );

  const found = journey !== null && (journey.direct.length > 0 || journey.transfers.length > 0);
  useEffect(() => {
    if (!found || to === null) return;
    remember({ from, to });
    // On a phone the results start below the fold: bring them into view after a choice, not on load.
    if (picked.current && window.matchMedia('(max-width: 767px)').matches) {
      resultsRef.current?.scrollIntoView({ block: 'start' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- remember is stable in effect; only a new trip should run this
  }, [found, from, to]);

  const lead = journey?.direct[0] ?? journey?.transfers[0]?.first;
  const leadColour = lead?.zone.colourHex;

  // The logo sticker follows the colour of the bus the search found.
  useEffect(() => {
    const root = document.documentElement;
    if (leadColour === undefined) root.style.removeProperty('--zone');
    else root.style.setProperty('--zone', leadColour);
    return () => {
      root.style.removeProperty('--zone');
    };
  }, [leadColour]);

  // The road the first bus follows, when the OpenStreetMap import has supplied it.
  const leadRouteId = lead?.route.id;
  useEffect(() => {
    if (leadRouteId === undefined || leadColour === undefined) return;
    let live = true;
    void shapeForRoute(leadRouteId, leadColour).then((line) => {
      if (live) setLoadedLine({ routeId: leadRouteId, line });
    });
    return () => {
      live = false;
    };
  }, [leadRouteId, leadColour]);
  const line = loadedLine?.routeId === leadRouteId ? (loadedLine?.line ?? null) : null;

  const fromPoint = useMemo<MapPoint | null>(() => {
    const at = from === null ? null : positionOfPlace(network, from);
    return from === null || at === null ? null : { name: from, position: at };
  }, [network, from]);
  const toPoint = useMemo<MapPoint | null>(() => {
    const at = to === null ? null : positionOfPlace(network, to);
    return to === null || at === null ? null : { name: to, position: at };
  }, [network, to]);
  const unlocated = [
    ...(from !== null && fromPoint === null ? [from] : []),
    ...(to !== null && toPoint === null ? [to] : []),
  ];
  const setTrip = (a: string, b: string): void => {
    picked.current = true;
    setFromText(a);
    setToText(b);
  };

  return (
    <>
      <section aria-labelledby="ask" className="mx-auto w-full max-w-6xl px-5 pt-3 pb-8 md:pt-8">
        <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:items-start">
          <div className="grid content-start gap-6">
            <h1 id="ask" className="display text-4xl sm:text-5xl">
              Which bus?
            </h1>
            <PlaceCombobox
              label="Going to"
              value={toText}
              onChange={(v) => {
                picked.current = true;
                setToText(v);
              }}
              places={places}
              placeholder="Gouyave"
              invalid={toText.trim() !== '' && to === null}
            />
            <PlaceCombobox
              label="Starting from (optional)"
              value={fromText}
              onChange={setFromText}
              places={places}
              placeholder="Anywhere"
              invalid={fromText.trim() !== '' && from === null}
            />
            {from !== null && to !== null ? (
              <p>
                <button
                  type="button"
                  onClick={() => {
                    setTrip(toText, fromText);
                  }}
                  className="-ml-2 min-h-11 px-2 font-semibold underline underline-offset-4"
                >
                  Swap: going {to} to {from}
                </button>
              </p>
            ) : null}
          </div>

          <StreetMap
            from={fromPoint}
            to={toPoint}
            terminals={terminals}
            line={line}
            unlocated={unlocated}
          />
        </div>
      </section>

      <div ref={resultsRef} className="scroll-mt-2">
        <div aria-live="polite">
          {samePlaces ? (
            <p className="mx-auto max-w-6xl px-5 pb-10 text-lg font-semibold">
              Choose two different places.
            </p>
          ) : journey === null ? (
            <>
              <TripLists onPick={setTrip} recent={trips} />
              <BusIdle zones={zoneList} />
            </>
          ) : (
            <BusResults journey={journey} from={from} to={to ?? ''} mode={mode} onMode={setMode} />
          )}
        </div>
      </div>
    </>
  );
}

function TripList({
  title,
  id,
  items,
  onPick,
}: {
  title: string;
  id: string;
  items: readonly (readonly [string, string])[];
  onPick: (a: string, b: string) => void;
}) {
  return (
    <section aria-labelledby={id} className="mx-auto w-full max-w-6xl px-5 pb-10">
      <h2 id={id} className="mb-1 text-lg font-semibold">
        {title}
      </h2>
      <ul className="grid gap-x-10 sm:grid-cols-2">
        {items.map(([a, b]) => (
          <li key={`${a}>${b}`} className="border-t border-line">
            <button
              type="button"
              onClick={() => {
                onPick(a, b);
              }}
              className="min-h-14 w-full text-left hover:underline hover:underline-offset-4"
            >
              {a === '' ? `Going to ${b}` : `${a} to ${b}`}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TripLists({
  onPick,
  recent,
}: {
  onPick: (a: string, b: string) => void;
  recent: readonly Trip[];
}) {
  return (
    <>
      {recent.length > 0 ? (
        <TripList
          title="Your recent trips"
          id="recent"
          items={recent.map((t) => [t.from ?? '', t.to] as const)}
          onPick={onPick}
        />
      ) : null}
      <TripList title="Common trips" id="popular" items={POPULAR} onPick={onPick} />
    </>
  );
}

function BusIdle({ zones }: { zones: ReturnType<typeof summariseZones> }) {
  return (
    <section aria-labelledby="bus-info" className="mx-auto w-full max-w-6xl px-5 pb-12">
      <h2 id="bus-info" className="text-lg font-semibold">
        Know the sticker on your bus?
      </h2>
      <p className="mb-4 max-w-[56ch] text-muted">
        Zone buses leave when full, so there are no times. Each has a coloured sticker at the top
        left of its windscreen. Choose yours to see where it goes.
      </p>
      <StickerPicker zones={zones} />
      <p className="mt-6">
        <Link href="/bus/routes" className="font-semibold underline underline-offset-4">
          See every bus route and fare
        </Link>
      </p>
    </section>
  );
}

/** Bus information for the search: which buses go there, the sticker to look for, the fare. */
function BusResults({
  journey,
  from,
  to,
  mode,
  onMode,
}: {
  journey: NonNullable<ReturnType<typeof planJourney>>;
  from: string | null;
  to: string;
  mode: DayMode;
  onMode: (mode: DayMode) => void;
}) {
  const { direct, transfers } = journey;
  const estimate = (direct[0] ?? transfers[0]?.first)?.fare.isEstimate === true;
  const heading =
    direct.length > 0
      ? `${String(direct.length)} ${direct.length === 1 ? 'bus goes' : 'buses go'} ${from === null ? 'to' : `from ${from} to`} ${to}`
      : transfers.length > 0
        ? 'No bus goes straight there. Change at a terminal.'
        : `No bus route links ${from ?? 'here'} and ${to}`;

  return (
    <section aria-labelledby="bus-heading">
      <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-x-8 gap-y-3 px-5 pb-4">
        <div>
          <h2 id="bus-heading" className="text-lg font-semibold">
            {heading}
          </h2>
          <p className="text-muted">Buses leave when full, so there are no times.</p>
        </div>
        <fieldset>
          <legend className="sr-only">Bus fares for</legend>
          <div className="inline-grid grid-cols-3 rounded-[4px] bg-land p-1">
            {DAYS.map((day) => (
              <label
                key={day.mode}
                className="grid min-h-11 cursor-pointer place-items-center rounded-[3px] px-4 text-sm font-semibold text-muted has-[:checked]:bg-ink has-[:checked]:text-salt has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink"
              >
                <input
                  type="radio"
                  name="day"
                  value={day.mode}
                  checked={mode === day.mode}
                  onChange={() => {
                    onMode(day.mode);
                  }}
                  className="sr-only"
                />
                {day.label}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      {direct.length > 0 ? (
        <ol className="border-b border-line">
          {direct.map((leg, i) => (
            <li key={leg.route.id}>
              <LegRow leg={leg} delay={i * 90} />
            </li>
          ))}
        </ol>
      ) : transfers.length > 0 ? (
        <ol className="grid grid-cols-[minmax(0,1fr)] gap-8">
          {transfers.map((t, i) => (
            <li key={t.hub} className="border-b border-line">
              <p className="mx-auto flex max-w-6xl flex-wrap items-baseline justify-between gap-x-6 px-5 pb-3">
                <span className="text-lg font-semibold">Change at {t.hub} Bus Terminal</span>
                <span className="text-muted">
                  Both buses together:{' '}
                  <span className="font-semibold text-ink">{format(t.total)}</span>
                </span>
              </p>
              <LegRow leg={t.first} delay={i * 100} />
              <LegRow leg={t.second} delay={i * 100 + 90} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="mx-auto max-w-6xl px-5 pb-8 text-lg">
          Not even with a change at St. George’s, Grenville or Sauteurs. Try a nearby town.
        </p>
      )}

      <ShareTrip heading={heading} />
      <div className="mx-auto grid max-w-6xl gap-1 px-5 pb-10 text-muted">
        <p>
          How to ride the bus: flag it at the roadside, tell the driver where you are getting off,
          and pay in cash on board.
        </p>
        {estimate ? (
          <p>These are the fares from 1 January 2027. Until then you may pay up to EC$1.00 less.</p>
        ) : null}
      </div>
    </section>
  );
}

function ShareTrip({ heading }: { heading: string }) {
  const [note, setNote] = useState('');
  const share = async (): Promise<void> => {
    const url = window.location.href;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: 'Windscreen', text: heading, url });
      } else {
        await navigator.clipboard.writeText(url);
        setNote('Link copied. Paste it into a message.');
      }
    } catch {
      // The person closed the share sheet, or the browser refused: nothing to report.
    }
  };
  return (
    <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 px-5 py-5">
      <button
        type="button"
        onClick={() => {
          void share();
        }}
        className="min-h-11 rounded-[4px] border border-ink px-5 font-semibold hover:bg-ink hover:text-salt"
      >
        Share this trip
      </button>
      <p role="status" className="font-semibold">
        {note}
      </p>
    </div>
  );
}
