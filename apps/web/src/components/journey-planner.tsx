'use client';

import {
  format,
  loadBusNetwork,
  samePlace,
  terminalPlaceName,
  type GtfsFiles,
} from '@windscreen/domain';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  fareDayFor,
  placeInfos,
  planJourney,
  resolvePlace,
  type DayMode,
  type Leg,
} from '@/lib/journey';
import type { Trip } from '@/lib/recent-trips';
import { summariseTerminals } from '@/lib/terminals';
import { summariseZones } from '@/lib/zones';
import { useRecentTrips } from '@/lib/use-recent-trips';
import { useToday } from '@/lib/use-today';
import { IslandMap, type MapMark } from './island-map';
import { LegRow } from './leg-row';
import { PlaceCombobox } from './place-combobox';
import { StickerPicker } from './sticker-picker';
import { TaxiBand } from './taxi-band';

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

export function JourneyPlanner({ files }: { files: GtfsFiles }) {
  const network = useMemo(() => loadBusNetwork(files), [files]);
  const places = useMemo(() => placeInfos(network), [network]);
  const zoneList = useMemo(() => summariseZones(network), [network]);
  const terminals = useMemo(() => summariseTerminals(network), [network]);
  const today = useToday();
  const params = useSearchParams();

  const [fromText, setFromText] = useState(params.get('from') ?? '');
  const [toText, setToText] = useState(params.get('to') ?? '');
  const [mode, setMode] = useState<DayMode>('today');
  const [selected, setSelected] = useState<string | null>(null);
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
    window.history.replaceState(null, '', query === '' ? '/' : `/?${query}`);
  }, [from, to]);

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

  // Pins for the terminals the first result uses: where to get on, where to get off, where to change.
  const marks = useMemo<MapMark[]>(() => {
    if (journey === null) return [];
    const legs: Leg[] = journey.direct[0]
      ? [journey.direct[0]]
      : journey.transfers[0]
        ? [journey.transfers[0].first, journey.transfers[0].second]
        : [];
    const hub = journey.transfers[0]?.hub;
    const out: MapMark[] = [];
    for (const leg of legs) {
      const t = terminals.find((x) => x.terminal.name === leg.terminalName);
      if (t === undefined || out.some((m) => m.terminalId === t.terminal.id)) continue;
      const town = terminalPlaceName(t.terminal);
      const role =
        hub !== undefined && samePlace(hub, town)
          ? 'Change here'
          : from !== null && samePlace(from, town)
            ? 'You get on'
            : to !== null && samePlace(to, town)
              ? 'You get off'
              : undefined;
      out.push({ terminalId: t.terminal.id, colour: leg.zone.colourHex, role });
    }
    // The ends of the trip may be terminal towns even when the bus's own terminal is the other end.
    const colour = (journey.direct[0] ?? journey.transfers[0]?.first)?.zone.colourHex;
    for (const t of terminals) {
      if (colour === undefined || out.some((m) => m.terminalId === t.terminal.id)) continue;
      const town = terminalPlaceName(t.terminal);
      if (from !== null && samePlace(from, town))
        out.push({ terminalId: t.terminal.id, colour, role: 'You get on' });
      else if (to !== null && samePlace(to, town))
        out.push({ terminalId: t.terminal.id, colour, role: 'You get off' });
    }
    return out;
  }, [journey, terminals, from, to]);

  const setTrip = (a: string, b: string): void => {
    picked.current = true;
    setFromText(a);
    setToText(b);
  };

  const idle = journey === null && !samePlaces;

  return (
    <>
      <section aria-labelledby="ask" className="mx-auto w-full max-w-6xl px-5 pt-3 pb-8 md:pt-8">
        <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:items-start">
          <div className="grid content-start gap-6">
            <h1 id="ask" className="display text-4xl sm:text-5xl">
              Where to?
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
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-muted">Fares for</legend>
              <div className="inline-grid grid-cols-3 rounded-full bg-land p-1">
                {DAYS.map((day) => (
                  <label
                    key={day.mode}
                    className="grid min-h-11 cursor-pointer place-items-center rounded-full px-5 font-semibold text-muted has-[:checked]:bg-ink has-[:checked]:text-salt has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink"
                  >
                    <input
                      type="radio"
                      name="day"
                      value={day.mode}
                      checked={mode === day.mode}
                      onChange={() => {
                        setMode(day.mode);
                      }}
                      className="sr-only"
                    />
                    {day.label}
                  </label>
                ))}
              </div>
              <p className="mt-2 text-sm text-muted">Sunday and holiday fares are EC$1 more.</p>
            </fieldset>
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

          <div className={`mx-auto w-full max-w-sm lg:max-w-none ${idle ? '' : 'hidden lg:block'}`}>
            <IslandMap
              terminals={terminals}
              marks={marks}
              selected={selected}
              onSelect={setSelected}
            />
          </div>
        </div>
      </section>

      <div aria-live="polite" ref={resultsRef} className="scroll-mt-2">
        {samePlaces ? (
          <p className="mx-auto max-w-6xl px-5 pb-10 text-lg font-semibold">
            Choose two different places.
          </p>
        ) : journey === null ? (
          <Idle onPick={setTrip} zones={zoneList} recent={trips} />
        ) : (
          <Results
            journey={journey}
            from={from}
            to={to ?? ''}
            map={
              <IslandMap
                terminals={terminals}
                marks={marks}
                selected={selected}
                onSelect={setSelected}
              />
            }
          />
        )}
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

function Idle({
  onPick,
  zones,
  recent,
}: {
  onPick: (a: string, b: string) => void;
  zones: ReturnType<typeof summariseZones>;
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
      <section aria-labelledby="wall" className="mx-auto w-full max-w-6xl px-5 pb-12">
        <h2 id="wall" className="mb-1 text-lg font-semibold">
          Know the sticker on your bus?
        </h2>
        <StickerPicker zones={zones} />
      </section>
    </>
  );
}

function Results({
  journey,
  from,
  to,
  map,
}: {
  journey: NonNullable<ReturnType<typeof planJourney>>;
  from: string | null;
  to: string;
  map: ReactNode;
}) {
  const { direct, transfers } = journey;
  const [tab, setTab] = useState<'bus' | 'taxi'>('bus');
  const estimate = (direct[0] ?? transfers[0]?.first)?.fare.isEstimate === true;
  const busCount = direct.length > 0 ? direct.length : transfers.length;
  const heading =
    direct.length > 0
      ? `${String(direct.length)} ${direct.length === 1 ? 'bus goes' : 'buses go'} ${from === null ? 'to' : `from ${from} to`} ${to}`
      : transfers.length > 0
        ? 'No bus goes straight there. Change at a terminal.'
        : `No bus route links ${from ?? 'here'} and ${to}`;

  return (
    <>
      <ResultTabs
        tab={tab}
        onTab={setTab}
        busLabel={busCount > 0 ? `Bus (${String(busCount)})` : 'Bus'}
      />
      {tab === 'taxi' ? (
        <div id="panel-taxi" role="tabpanel" aria-labelledby="tab-taxi">
          <TaxiBand />
        </div>
      ) : (
        <div id="panel-bus" role="tabpanel" aria-labelledby="tab-bus">
          <div className="mx-auto max-w-6xl px-5 pt-6 pb-5">
            <h2 className="display text-2xl sm:text-3xl">{heading}</h2>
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
              Not even with a change at St. George’s, Grenville or Sauteurs. Try the Taxi tab, or a
              nearby town.
            </p>
          )}

          <section aria-label="Map" className="mx-auto max-w-sm px-5 pt-2 pb-6 lg:hidden">
            {map}
          </section>

          <ShareTrip heading={heading} />
          <div className="mx-auto grid max-w-6xl gap-1 px-5 pb-10 text-muted">
            <p>
              How to ride: flag the bus at the roadside, tell the driver where you are getting off,
              and pay in cash on board.
            </p>
            {estimate ? (
              <p>
                These are the fares from 1 January 2027. Until then you may pay up to EC$1.00 less.
              </p>
            ) : null}
          </div>
        </div>
      )}
    </>
  );
}

/** Bus and Taxi as two plain tabs. Arrow keys move between them, as on any tab bar. */
function ResultTabs({
  tab,
  onTab,
  busLabel,
}: {
  tab: 'bus' | 'taxi';
  onTab: (tab: 'bus' | 'taxi') => void;
  busLabel: string;
}) {
  const tabs = [
    { id: 'bus', label: busLabel },
    { id: 'taxi', label: 'Taxi' },
  ] as const;
  return (
    <div className="mx-auto max-w-6xl border-b border-line px-5">
      <div role="tablist" aria-label="Ways to travel" className="flex gap-6">
        {tabs.map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => {
              onTab(t.id);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                event.preventDefault();
                const next = t.id === 'bus' ? 'taxi' : 'bus';
                onTab(next);
                document.getElementById(`tab-${next}`)?.focus();
              }
            }}
            className={`-mb-px min-h-12 border-b-2 text-lg font-semibold ${tab === t.id ? 'border-ink' : 'border-transparent text-muted hover:text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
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
        className="min-h-11 rounded-full border border-ink px-5 font-semibold hover:bg-ink hover:text-salt"
      >
        Share this trip
      </button>
      <p role="status" className="font-semibold">
        {note}
      </p>
    </div>
  );
}
