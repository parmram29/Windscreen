'use client';

import {
  add,
  busFare,
  findBusMatchesByPlaceNames,
  findBusTransfers,
  format,
  listBusPlaces,
  loadBusNetwork,
  originTerminal,
  samePlace,
  TAXI_TIERS,
  TIER_PROFILES,
  type BusMatch,
  type BusNetwork,
  type BusTransfer,
  type GtfsFiles,
} from '@windscreen/domain';
import { useMemo, useState } from 'react';
import { useToday } from '@/lib/use-today';
import { PlaceField } from './place-field';
import { stickerLabel, ZoneSticker } from './zone-sticker';

const EXAMPLES: readonly (readonly [string, string])[] = [
  ["St. George's", 'Gouyave'],
  ["St. George's", 'Grand Anse'],
  ['Grenville', 'Sauteurs'],
];

function resolvePlace(places: readonly string[], text: string): string | null {
  return places.find((place) => samePlace(place, text.trim())) ?? null;
}

export function TripPlanner({ files }: { files: GtfsFiles }) {
  const network = useMemo(() => loadBusNetwork(files), [files]);
  const places = useMemo(() => listBusPlaces(network), [network]);
  const today = useToday();

  const [fromText, setFromText] = useState('');
  const [toText, setToText] = useState('');
  const [dateChoice, setDateChoice] = useState('');
  const [holiday, setHoliday] = useState(false);
  const date = dateChoice || today;

  const from = resolvePlace(places, fromText);
  const to = resolvePlace(places, toText);
  const ready = from !== null && to !== null && date !== '';
  const samePlaces = from !== null && to !== null && samePlace(from, to);

  const direct = useMemo(
    () => (ready && !samePlaces ? findBusMatchesByPlaceNames(network, from, to) : []),
    [network, ready, samePlaces, from, to],
  );
  const transfers = useMemo(
    () => (ready && !samePlaces && direct.length === 0 ? findBusTransfers(network, from, to) : []),
    [network, ready, samePlaces, direct.length, from, to],
  );

  const day = { date, isPublicHoliday: holiday };

  return (
    <div className="space-y-8">
      <form
        className="space-y-4 rounded-2xl border border-line bg-surface p-4 shadow-sm"
        onSubmit={(event) => {
          event.preventDefault();
        }}
      >
        <PlaceField
          label="From"
          value={fromText}
          onChange={setFromText}
          places={places}
          invalid={fromText.trim() !== '' && from === null}
        />
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => {
              setFromText(toText);
              setToText(fromText);
            }}
            className="min-h-11 rounded-full border border-line px-4 text-sm font-medium hover:bg-background"
          >
            ⇅ Swap
          </button>
        </div>
        <PlaceField
          label="To"
          value={toText}
          onChange={setToText}
          places={places}
          invalid={toText.trim() !== '' && to === null}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ride-date" className="mb-1 block text-sm font-semibold">
              Day of travel
            </label>
            <input
              id="ride-date"
              type="date"
              value={date}
              onChange={(event) => {
                setDateChoice(event.target.value);
              }}
              className="min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-base"
            />
          </div>
          <label className="flex min-h-12 items-center gap-3 self-end text-sm">
            <input
              type="checkbox"
              checked={holiday}
              onChange={(event) => {
                setHoliday(event.target.checked);
              }}
              className="h-5 w-5 accent-[var(--brand)]"
            />
            Public holiday (EC$1.00 more)
          </label>
        </div>
        {fromText.trim() === '' && toText.trim() === '' ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">Try:</span>
            {EXAMPLES.map(([a, b]) => (
              <button
                key={`${a}-${b}`}
                type="button"
                onClick={() => {
                  setFromText(a);
                  setToText(b);
                }}
                className="min-h-11 rounded-full border border-line px-3 hover:bg-background"
              >
                {a} → {b}
              </button>
            ))}
          </div>
        ) : null}
      </form>

      <div aria-live="polite" className="space-y-8">
        {samePlaces ? (
          <Notice tone="warn">Pick two different places.</Notice>
        ) : !ready ? (
          <p className="text-muted">
            Choose where you are and where you are going. We show the zone bus to flag, its fare,
            and taxi tiers side by side.
          </p>
        ) : (
          <>
            <BusResults
              network={network}
              direct={direct}
              transfers={transfers}
              from={from}
              to={to}
              day={day}
            />
            <TaxiPanel />
          </>
        )}
      </div>
    </div>
  );
}

function Notice({ tone, children }: { tone: 'warn' | 'ok' | 'bad'; children: React.ReactNode }) {
  const style =
    tone === 'warn'
      ? 'bg-[var(--warn-bg)] text-[var(--warn-fg)]'
      : tone === 'ok'
        ? 'bg-[var(--ok-bg)] text-[var(--ok-fg)]'
        : 'bg-[var(--bad-bg)] text-[var(--bad-fg)]';
  return <p className={`rounded-xl px-4 py-3 text-sm ${style}`}>{children}</p>;
}

interface BusResultsProps {
  readonly network: BusNetwork;
  readonly direct: readonly BusMatch[];
  readonly transfers: readonly BusTransfer[];
  readonly from: string;
  readonly to: string;
  readonly day: { date: string; isPublicHoliday: boolean };
}

function BusResults({ network, direct, transfers, from, to, day }: BusResultsProps) {
  const sample = direct[0] ?? transfers[0]?.first;
  const anyEstimate = sample !== undefined && busFare(network, sample.route, day).isEstimate;

  return (
    <section aria-labelledby="bus-heading" className="space-y-4">
      <h2 id="bus-heading" className="text-2xl font-bold tracking-tight">
        Bus
      </h2>
      {anyEstimate ? (
        <Notice tone="warn">
          Fares shown are the new fares from 1 January 2027. Before then the fare you pay may be up
          to EC$1.00 lower.
        </Notice>
      ) : null}

      {direct.length > 0 ? (
        <ul className="space-y-3">
          {direct.map((match) => (
            <li key={match.route.id}>
              <BusCard network={network} match={match} day={day} />
            </li>
          ))}
        </ul>
      ) : transfers.length > 0 ? (
        <>
          <p>
            No single bus serves both {from} and {to}. You can change buses at a terminal:
          </p>
          <ul className="space-y-4">
            {transfers.map((transfer) => (
              <li
                key={transfer.terminal.id}
                className="space-y-3 rounded-2xl border border-line bg-surface p-4"
              >
                <p className="font-semibold">
                  Change at {transfer.terminal.name} · total{' '}
                  {format(
                    add(
                      busFare(network, transfer.first.route, day).total,
                      busFare(network, transfer.second.route, day).total,
                    ),
                  )}
                </p>
                <BusCard network={network} match={transfer.first} day={day} compact />
                <BusCard network={network} match={transfer.second} day={day} compact />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Notice tone="warn">
          We found no bus that names both {from} and {to}, even with a change at a terminal. A taxi
          may be your best option.
        </Notice>
      )}
    </section>
  );
}

function BusCard({
  network,
  match,
  day,
  compact = false,
}: {
  network: BusNetwork;
  match: BusMatch;
  day: { date: string; isPublicHoliday: boolean };
  compact?: boolean;
}) {
  const fare = busFare(network, match.route, day);
  const terminal = originTerminal(match.route, network.terminals);
  const colourKnown = !/not yet/i.test(match.zone.stickerColour);
  return (
    <article
      className={`rounded-2xl border border-line bg-surface p-4 ${compact ? 'bg-background' : 'shadow-sm'}`}
    >
      <div className="flex items-start gap-4">
        <ZoneSticker route={match.route} zone={match.zone} />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">
            {match.board.placeName} → {match.alight.placeName}
          </h3>
          <p className="text-sm text-muted">{match.route.longName}</p>
          <p className="mt-1 text-sm">{stickerLabel(match.zone)}</p>
        </div>
        <p className="text-right">
          <span className="block text-xl font-bold tabular-nums">{format(fare.total)}</span>
          {fare.surcharge.cents > 0 ? (
            <span className="block text-xs text-muted">
              {format(fare.baseFare)} + {format(fare.surcharge)} Sunday/holiday
            </span>
          ) : null}
        </p>
      </div>
      <ul className="mt-3 space-y-1 text-sm text-muted">
        {terminal !== null ? <li>Leaves from {terminal.name}.</li> : null}
        <li>
          {colourKnown
            ? `Flag it at the roadside. Look for the ${match.zone.stickerColour.toLowerCase()} sticker at the top left of the windscreen.`
            : 'Flag it at the roadside. This zone’s sticker colour is not confirmed yet, so check the route code with the driver.'}
        </li>
        <li>Matched by place names, not a map. Tell the driver where you are getting off.</li>
      </ul>
    </article>
  );
}

function TaxiPanel() {
  return (
    <section aria-labelledby="taxi-heading" className="space-y-4">
      <h2 id="taxi-heading" className="text-2xl font-bold tracking-tight">
        Taxi
      </h2>
      <Notice tone="warn">
        Taxi prices and booking are not open yet. We will not show a number until the rates are set.
      </Notice>
      <ul className="grid gap-3 sm:grid-cols-3">
        {TAXI_TIERS.map((tier) => (
          <li key={tier} className="rounded-2xl border border-line bg-surface p-4">
            <h3 className="font-semibold">{TIER_PROFILES[tier].label}</h3>
            <p className="text-sm text-muted">
              Up to {String(TIER_PROFILES[tier].passengerSeats)} riders
            </p>
            <p className="mt-2 text-sm font-medium">Price not set yet</p>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">
        When rates are set, every quote will list the base fare, the per-km charge and the
        per-minute charge. The driver keeps the whole fare: commission is EC$0.00.
      </p>
    </section>
  );
}
