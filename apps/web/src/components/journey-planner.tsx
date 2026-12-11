'use client';

import { format, loadBusNetwork, samePlace, type GtfsFiles } from '@windscreen/domain';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fareDayFor, placeInfos, planJourney, resolvePlace, type DayMode } from '@/lib/journey';
import type { Trip } from '@/lib/recent-trips';
import { summariseZones } from '@/lib/zones';
import { useRecentTrips } from '@/lib/use-recent-trips';
import { useToday } from '@/lib/use-today';
import { LegBand } from './leg-band';
import { PlaceCombobox } from './place-combobox';
import { TaxiBand } from './taxi-band';
import { ZoneWall } from './zone-wall';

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
  const zoneWall = useMemo(() => summariseZones(network), [network]);
  const today = useToday();
  const params = useSearchParams();

  const [fromText, setFromText] = useState(params.get('from') ?? '');
  const [toText, setToText] = useState(params.get('to') ?? '');
  const [mode, setMode] = useState<DayMode>('today');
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

  const setTrip = (a: string, b: string): void => {
    picked.current = true;
    setFromText(a);
    setToText(b);
  };

  return (
    <>
      <section
        aria-labelledby="ask"
        className="mx-auto w-full max-w-6xl px-5 pt-4 pb-6 md:pt-8 md:pb-10"
      >
        <h1 id="ask" className="sr-only">
          Find a bus or taxi in Grenada
        </h1>
        <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[1.5fr_1fr] lg:items-end">
          <PlaceCombobox
            size="headline"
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
          <div className="grid gap-5">
            <PlaceCombobox
              size="secondary"
              label="Starting from (optional)"
              value={fromText}
              onChange={setFromText}
              places={places}
              placeholder="Anywhere"
              invalid={fromText.trim() !== '' && from === null}
            />
            <fieldset>
              <legend className="mb-1 font-bold">Fares for</legend>
              <div className="grid grid-cols-3">
                {DAYS.map((day) => (
                  <label
                    key={day.mode}
                    className="grid min-h-12 cursor-pointer place-items-center border-b-[5px] border-line text-lg font-bold has-[:checked]:border-ink has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink"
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
              <p className="mt-1 text-sm text-muted">Sunday and holiday fares are EC$1 more.</p>
            </fieldset>
          </div>
        </div>
        {from === null && to === null && fromText === '' && toText === '' ? (
          <p className="mt-6 max-w-[52ch] text-lg">
            Type where you are going. We show the buses that go there, the sticker colour to look
            for, and the fare. Add where you are starting from to narrow it down.
          </p>
        ) : null}
        {from !== null && to !== null ? (
          <p className="mt-5">
            <button
              type="button"
              onClick={() => {
                setTrip(toText, fromText);
              }}
              className="-ml-2 min-h-11 px-2 font-bold underline decoration-[3px] underline-offset-[6px]"
            >
              Swap, going {to} to {from} instead
            </button>
          </p>
        ) : null}
      </section>

      <div aria-live="polite" ref={resultsRef} className="scroll-mt-2">
        {samePlaces ? (
          <p className="mx-auto max-w-6xl px-5 pb-10 text-lg font-bold">
            Choose two different places.
          </p>
        ) : journey === null ? (
          <Idle onPick={setTrip} zones={zoneWall} recent={trips} />
        ) : (
          <Results journey={journey} from={from} to={to ?? ''} />
        )}
      </div>
    </>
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
        <section aria-labelledby="recent" className="mx-auto w-full max-w-6xl px-5 pb-10">
          <h2 id="recent" className="mb-2 text-xl font-bold">
            Your recent trips
          </h2>
          <ul className="grid gap-x-10 sm:grid-cols-2">
            {recent.map((trip) => (
              <li key={`${trip.from ?? ''}>${trip.to}`} className="border-t border-line">
                <button
                  type="button"
                  onClick={() => {
                    onPick(trip.from ?? '', trip.to);
                  }}
                  className="min-h-14 w-full text-left text-lg font-bold hover:underline hover:decoration-[3px] hover:underline-offset-[6px]"
                >
                  {trip.from === null ? `Going to ${trip.to}` : `${trip.from} to ${trip.to}`}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section aria-labelledby="popular" className="mx-auto w-full max-w-6xl px-5 pb-12">
        <h2 id="popular" className="mb-2 text-xl font-bold">
          Common trips
        </h2>
        <ul className="grid gap-x-10 sm:grid-cols-2">
          {POPULAR.map(([a, b]) => (
            <li key={`${a}${b}`} className="border-t border-line">
              <button
                type="button"
                onClick={() => {
                  onPick(a, b);
                }}
                className="min-h-14 w-full text-left text-lg font-bold hover:underline hover:decoration-[3px] hover:underline-offset-[6px]"
              >
                {a} to {b}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="wall">
        <div className="mx-auto max-w-6xl px-5 pb-4">
          <h2 id="wall" className="text-xl font-bold">
            Know the sticker on your bus?
          </h2>
          <p className="max-w-[56ch] text-muted">
            Every bus carries its zone colour at the top left of the windscreen. Choose yours to see
            its routes.
          </p>
        </div>
        <ZoneWall zones={zones} />
      </section>
    </>
  );
}

function Results({
  journey,
  from,
  to,
}: {
  journey: NonNullable<ReturnType<typeof planJourney>>;
  from: string | null;
  to: string;
}) {
  const { direct, transfers } = journey;
  const [tab, setTab] = useState<'bus' | 'taxi'>('bus');
  const estimate = (direct[0] ?? transfers[0]?.first)?.fare.isEstimate === true;
  const busCount = direct.length > 0 ? direct.length : transfers.length;
  const heading =
    direct.length > 0
      ? `${String(direct.length)} ${direct.length === 1 ? 'bus goes' : 'buses go'} ${from === null ? 'to' : `from ${from} to`} ${to}`
      : transfers.length > 0
        ? `No bus goes straight there. Change at a terminal.`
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
            <h2 className="display-narrow text-[clamp(1.75rem,5vw,2.75rem)]">{heading}</h2>
          </div>

          {direct.length > 0 ? (
            <ol>
              {direct.map((leg, i) => (
                <li key={leg.route.id}>
                  <LegBand leg={leg} delay={i * 110} />
                </li>
              ))}
            </ol>
          ) : transfers.length > 0 ? (
            <ol className="grid grid-cols-[minmax(0,1fr)] gap-10">
              {transfers.map((t, i) => (
                <li key={t.hub}>
                  <p className="mx-auto flex max-w-6xl flex-wrap items-baseline justify-between gap-x-6 px-5 pb-3">
                    <span className="text-xl font-bold">Change at {t.hub} Bus Terminal</span>
                    <span className="font-bold">Both buses together: {format(t.total)}</span>
                  </p>
                  <LegBand leg={t.first} delay={i * 120} />
                  <LegBand leg={t.second} delay={i * 120 + 110} />
                </li>
              ))}
            </ol>
          ) : (
            <p className="mx-auto max-w-6xl px-5 pb-8 text-lg">
              Not even with a change at St. George’s, Grenville or Sauteurs. Try the Taxi tab, or a
              nearby town.
            </p>
          )}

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
    <div className="mx-auto max-w-6xl px-5">
      <div role="tablist" aria-label="Ways to travel" className="grid grid-cols-2 sm:max-w-md">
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
            className={`min-h-14 border-b-[5px] text-xl font-bold ${tab === t.id ? 'border-ink' : 'border-line text-muted hover:text-ink'}`}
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
    <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 px-5 py-4">
      <button
        type="button"
        onClick={() => {
          void share();
        }}
        className="min-h-12 bg-ink px-6 font-bold text-salt"
      >
        Share this trip
      </button>
      <p role="status" className="font-bold">
        {note}
      </p>
    </div>
  );
}
