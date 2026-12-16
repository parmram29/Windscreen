'use client';

import { estimatePickupMinutes } from '@windscreen/domain';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RidePin } from '@/components/ride-pin';
import { googleEnabled, googleLabel } from '@/lib/google-maps';
import { labelPoint, type Spot } from '@/lib/places-api';
import {
  cancelRide,
  GRENADA_CENTRE,
  metresBetween,
  requestRide,
  shareRide,
  TIERS,
  type Point,
  type Ride,
  type Tier,
} from '@/lib/ride-api';
import { readRecentPlaces, rememberPlace } from '@/lib/recent-places';
import { signInHref, useSession } from '@/lib/use-session';
import { useActiveRide, useLocation, useNearby, useQuotes } from '@/lib/use-ride-data';
import { PlaceField } from './place-field';
import { TaxiMap } from './taxi-map';

const primary =
  'inline-flex min-h-12 w-full items-center justify-center rounded-[4px] bg-ink px-6 font-semibold text-salt hover:bg-ink/90 disabled:opacity-50';
const quiet =
  'inline-flex min-h-12 items-center justify-center rounded-[4px] px-6 font-semibold text-ink ring-1 ring-inset ring-ink hover:bg-ink hover:text-salt disabled:opacity-50';

const PLAN_KEY = 'windscreen.ride-plan.v1';
const TIER_NAME: Record<Tier, string> = { standard: 'Standard', xl: 'XL', deluxe: 'Deluxe' };
const TIER_NOTE: Record<Tier, string> = {
  standard: 'Seats 4',
  xl: 'Seats 6',
  deluxe: 'Seats 4, newer luxury car',
};

const pointOf = (s: Spot | null): Point | null => (s === null ? null : { lat: s.lat, lng: s.lng });

/** The whole taxi experience: find a place, see cars, choose a car, request, and follow the ride. */
export function RideApp() {
  const session = useSession();
  const signedIn = session.status === 'signed-in';
  const location = useLocation();
  const active = useActiveRide(signedIn);

  const [pickup, setPickup] = useState<Spot | null>(null);
  const [dropoff, setDropoff] = useState<Spot | null>(null);
  const [picking, setPicking] = useState<'pickup' | 'dropoff' | null>(null);
  const [pin, setPin] = useState<{ point: Point; label: string } | null>(null);
  const [passengers, setPassengers] = useState(1);
  const [wantedTier, setTier] = useState<Tier>('standard');
  const [focus, setFocus] = useState<Point | null>(null);
  const [restored, setRestored] = useState(false);

  // A plan survives the trip to the sign-in page and back.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(PLAN_KEY) ?? 'null') as {
        pickup: Spot | null;
        dropoff: Spot | null;
      } | null;
      if (saved !== null) {
        /* eslint-disable react-hooks/set-state-in-effect -- reading sessionStorage can only happen after hydration */
        setPickup(saved.pickup);
        setDropoff(saved.dropoff);
        /* eslint-enable react-hooks/set-state-in-effect */
      }
    } catch {
      // A damaged saved plan is ignored.
    }
    setRestored(true);
  }, []);
  useEffect(() => {
    if (!restored) return;
    sessionStorage.setItem(PLAN_KEY, JSON.stringify({ pickup, dropoff }));
  }, [restored, pickup, dropoff]);

  // The phone's position is the default pick-up, until the person chooses another.
  const usedGps = useRef(false);
  useEffect(() => {
    if (!restored || usedGps.current || location.position === null || pickup !== null) return;
    usedGps.current = true;
    setPickup({ label: 'Current location', ...location.position, source: 'gps' });
    setFocus(location.position);
  }, [restored, location.position, pickup]);

  const ride = active.ride;
  const rideLive =
    ride !== null && ['requested', 'accepted', 'arrived', 'in_progress'].includes(ride.status);
  const centre = pointOf(pickup) ?? location.position ?? GRENADA_CENTRE;
  const nearby = useNearby(rideLive && ride !== null ? ride.pickup : centre);
  const quotes = useQuotes(
    picking === null && !rideLive ? pointOf(pickup) : null,
    picking === null && !rideLive ? pointOf(dropoff) : null,
    passengers,
  );

  // While a pin is being placed, name the spot under it.
  const labelRequest = useRef<AbortController | null>(null);
  const onCentre = useCallback((point: Point) => {
    setPin({ point, label: '' });
    labelRequest.current?.abort();
    const controller = new AbortController();
    labelRequest.current = controller;
    labelPoint(point.lat, point.lng, controller.signal)
      .then(async (l) => {
        if (!l.inGrenada) return 'Outside Grenada';
        // With Google on, its name for the spot is usually the better one; ours is the fallback.
        const better = googleEnabled ? await googleLabel(point).catch(() => null) : null;
        return better ?? l.label;
      })
      .then((label) => {
        if (!controller.signal.aborted) setPin({ point, label });
      })
      .catch(() => undefined);
  }, []);

  const startPicking = (which: 'pickup' | 'dropoff'): void => {
    const from =
      pointOf(which === 'pickup' ? pickup : dropoff) ??
      pointOf(pickup) ??
      location.position ??
      GRENADA_CENTRE;
    setPicking(which);
    setFocus({ ...from });
    onCentre(from);
  };
  const confirmPin = (): void => {
    if (picking === null || pin === null) return;
    const spot: Spot = {
      label: pin.label === '' ? 'Dropped pin' : pin.label,
      ...pin.point,
      source: 'map',
    };
    if (picking === 'pickup') setPickup(spot);
    else setDropoff(spot);
    setPicking(null);
    setPin(null);
  };

  const options = quotes.options;
  // If the car type picked is too small for the party, fall back to the first that fits.
  const chosen = options?.find((o) => o.tier === wantedTier) ?? options?.[0] ?? null;
  const tier = chosen?.tier ?? wantedTier;

  const mapDriver =
    ride !== null && ride.counterpartPosition !== null && ride.status !== 'requested'
      ? { lat: ride.counterpartPosition.lat, lng: ride.counterpartPosition.lng }
      : null;

  return (
    <div className="grid min-h-0 flex-1 grid-rows-[minmax(14rem,1fr)_auto] lg:grid-cols-[27rem_1fr] lg:grid-rows-1">
      <div className="relative order-1 min-h-0 lg:order-2">
        <TaxiMap
          me={location.position}
          pickup={
            rideLive && ride !== null ? ride.pickup : picking === null ? pointOf(pickup) : null
          }
          dropoff={
            rideLive && ride !== null ? ride.dropoff : picking === null ? pointOf(dropoff) : null
          }
          cars={nearby?.drivers ?? []}
          driver={mapDriver}
          phase={
            ride !== null && mapDriver !== null
              ? ride.status === 'in_progress'
                ? 'trip'
                : 'pickup'
              : 'plan'
          }
          picking={picking}
          onCentre={onCentre}
          focus={focus}
          label="Street map of Grenada with nearby taxis. Drag to move, use the plus and minus buttons to zoom."
        />
      </div>

      <div className="order-2 max-h-[52dvh] overflow-y-auto border-t border-line bg-salt lg:order-1 lg:max-h-none lg:border-t-0 lg:border-r">
        <div className="grid gap-5 px-5 py-5">
          {picking !== null ? (
            <PickSheet
              which={picking}
              label={pin?.label ?? ''}
              onConfirm={confirmPin}
              onCancel={() => {
                setPicking(null);
                setPin(null);
              }}
            />
          ) : ride !== null ? (
            <ActiveSheet
              ride={ride}
              dropoffLabel={dropoff?.label ?? ''}
              onChange={active.set}
              onDone={() => {
                active.set(null);
                setDropoff(null);
              }}
            />
          ) : pickup !== null && dropoff !== null ? (
            <ChooseSheet
              pickup={pickup}
              dropoff={dropoff}
              onEdit={() => {
                setDropoff(null);
              }}
              options={options}
              failed={quotes.failed}
              nearby={nearby}
              tier={tier}
              onTier={setTier}
              passengers={passengers}
              onPassengers={setPassengers}
              chosen={chosen}
              signedIn={signedIn}
              sessionLoading={session.status === 'loading'}
              onRequested={(r) => {
                rememberPlace(dropoff);
                active.set(r);
              }}
            />
          ) : (
            <PlanSheet
              pickup={pickup}
              dropoff={dropoff}
              setPickup={setPickup}
              setDropoff={setDropoff}
              near={location.position ?? pointOf(pickup)}
              onChoose={startPicking}
              locationState={location.state}
              onUseLocation={() => {
                if (location.position !== null) {
                  setPickup({ label: 'Current location', ...location.position, source: 'gps' });
                  setFocus(location.position);
                } else {
                  usedGps.current = false;
                  location.request();
                }
              }}
              cars={nearby}
              signedIn={signedIn}
              signedOut={session.status === 'anonymous'}
              configured={session.status === 'anonymous' ? session.configured : true}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function PlanSheet(props: {
  pickup: Spot | null;
  dropoff: Spot | null;
  setPickup: (s: Spot | null) => void;
  setDropoff: (s: Spot | null) => void;
  near: Point | null;
  onChoose: (which: 'pickup' | 'dropoff') => void;
  locationState: string;
  onUseLocation: () => void;
  cars: ReturnType<typeof useNearby>;
  signedIn: boolean;
  signedOut: boolean;
  configured: boolean;
}) {
  const count = props.cars?.drivers.length ?? null;
  const soonest =
    props.cars === null
      ? null
      : Math.min(...props.cars.drivers.map((d) => d.minutesAway), Infinity);
  const recents = useMemo(() => (typeof window === 'undefined' ? [] : readRecentPlaces()), []);
  return (
    <>
      <h1 className="display text-3xl">Where to?</h1>
      <PlaceField
        label="Pick-up"
        placeholder={props.locationState === 'asking' ? 'Finding you…' : 'Where are you?'}
        value={props.pickup}
        near={props.near}
        onChange={props.setPickup}
        onChooseOnMap={() => {
          props.onChoose('pickup');
        }}
        onUseLocation={props.onUseLocation}
      />
      <PlaceField
        label="Drop-off"
        placeholder="Street, place, business or address"
        value={props.dropoff}
        near={props.near}
        onChange={props.setDropoff}
        onChooseOnMap={() => {
          props.onChoose('dropoff');
        }}
      />
      {props.locationState === 'denied' ? (
        <p role="status" className="text-sm text-muted">
          Location is off for this site, so enter your pick-up or put a pin on the map.
        </p>
      ) : null}
      <p role="status" className="border-t border-line pt-4 text-muted">
        {count === null
          ? 'Looking for taxis near you…'
          : count === 0
            ? 'No drivers are online near you right now. You can still plan a trip.'
            : `${String(count)} ${count === 1 ? 'taxi' : 'taxis'} nearby, the closest about ${String(soonest)} min away.`}
      </p>

      {recents.length > 0 && props.dropoff === null ? (
        <section aria-labelledby="recent">
          <h2 id="recent" className="text-base font-semibold">
            Recent
          </h2>
          <ul>
            {recents.map((spot) => (
              <li key={spot.label} className="border-b border-line">
                <button
                  type="button"
                  className="min-h-12 w-full text-left"
                  onClick={() => {
                    props.setDropoff(spot);
                  }}
                >
                  {spot.label}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {props.signedIn ? (
        <p>
          <Link href="/account" className="font-semibold underline underline-offset-4">
            Your account
          </Link>
        </p>
      ) : props.signedOut && props.configured ? (
        <section aria-labelledby="account-heading" className="grid gap-3 border-t border-line pt-4">
          <h2 id="account-heading" className="text-base font-semibold">
            Ride or drive with Windscreen
          </h2>
          <div className="flex flex-wrap gap-3">
            <a
              href={signInHref({ signUp: true, role: 'rider', returnTo: '/taxi' })}
              className={quiet}
            >
              Create a rider account
            </a>
            <a
              href={signInHref({ signUp: true, role: 'driver', returnTo: '/drive/verify' })}
              className={quiet}
            >
              Create a driver account
            </a>
          </div>
          <p>
            Already have an account?{' '}
            <a
              href={signInHref({ returnTo: '/taxi' })}
              className="font-semibold underline underline-offset-4"
            >
              Sign in
            </a>
          </p>
        </section>
      ) : null}
    </>
  );
}

function PickSheet(props: {
  which: 'pickup' | 'dropoff';
  label: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <>
      <h1 className="display text-2xl">
        {props.which === 'pickup' ? 'Set your pick-up' : 'Set your drop-off'}
      </h1>
      <p className="text-muted">Drag the map so the pin sits on the spot.</p>
      <p aria-live="polite" className="min-h-7 text-lg font-semibold">
        {props.label === '' ? 'Finding the name…' : props.label}
      </p>
      <button type="button" onClick={props.onConfirm} className={primary}>
        {props.which === 'pickup' ? 'Confirm pick-up' : 'Confirm drop-off'}
      </button>
      <button
        type="button"
        onClick={props.onCancel}
        className="justify-self-start font-semibold underline underline-offset-4"
      >
        Cancel
      </button>
    </>
  );
}

function ChooseSheet(props: {
  pickup: Spot;
  dropoff: Spot;
  onEdit: () => void;
  options: ReturnType<typeof useQuotes>['options'];
  failed: string | null;
  nearby: ReturnType<typeof useNearby>;
  tier: Tier;
  onTier: (t: Tier) => void;
  passengers: number;
  onPassengers: (n: number) => void;
  chosen: NonNullable<ReturnType<typeof useQuotes>['options']>[number] | null;
  signedIn: boolean;
  sessionLoading: boolean;
  onRequested: (ride: Ride) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const priced = props.chosen?.quote != null;

  const request = (): void => {
    if (props.chosen === null) return;
    setBusy(true);
    setError(null);
    requestRide({
      pickup: props.pickup,
      dropoff: props.dropoff,
      tier: props.chosen.tier,
      passengers: props.passengers,
    })
      .then(props.onRequested)
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Could not request the ride. Try again');
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <>
      <div className="grid gap-1">
        <h1 className="display text-2xl">Choose a ride</h1>
        <p className="text-muted">
          <span className="font-semibold text-ink">{props.pickup.label}</span> to{' '}
          <span className="font-semibold text-ink">{props.dropoff.label}</span>
        </p>
        <button
          type="button"
          onClick={props.onEdit}
          className="justify-self-start font-semibold underline underline-offset-4"
        >
          Change trip
        </button>
      </div>

      {props.failed !== null ? (
        <p role="alert" className="font-semibold text-alert">
          {props.failed}
        </p>
      ) : props.options === null ? (
        <p role="status" className="text-muted">
          Pricing your trip…
        </p>
      ) : (
        <fieldset className="grid">
          <legend className="sr-only">Car type</legend>
          {TIERS.map((t) => {
            const option = props.options?.find((o) => o.tier === t);
            if (option === undefined) return null;
            const cars = props.nearby?.byTier[t];
            const selected = props.tier === t;
            return (
              <label
                key={t}
                className={`flex min-h-16 cursor-pointer items-center justify-between gap-4 border-b border-line px-3 py-3 ${selected ? 'bg-land ring-2 ring-ink ring-inset' : ''}`}
              >
                <input
                  type="radio"
                  name="tier"
                  className="sr-only"
                  checked={selected}
                  onChange={() => {
                    props.onTier(t);
                  }}
                />
                <span className="grid">
                  <span className="text-lg font-semibold">{TIER_NAME[t]}</span>
                  <span className="text-sm text-muted">
                    {TIER_NOTE[t]}
                    {cars === undefined
                      ? ''
                      : cars.minutesAway === null
                        ? ' · No car nearby'
                        : ` · ${String(cars.minutesAway)} min away`}
                  </span>
                </span>
                <span className="text-right text-lg font-semibold">
                  {option.quote === null ? (
                    <span className="text-sm font-normal text-muted">Fare not set yet</span>
                  ) : (
                    option.quote.total.formatted
                  )}
                </span>
              </label>
            );
          })}
        </fieldset>
      )}

      {props.chosen?.quote != null ? (
        <p className="text-sm text-muted">
          About {String(Math.max(1, Math.round(props.chosen.durationSeconds / 60)))} min,{' '}
          {(props.chosen.distanceMeters / 1000).toFixed(1)} km
          {props.chosen.estimateSource === 'straight-line' ? ' (straight-line estimate)' : ''}. The
          driver keeps the whole fare.
        </p>
      ) : null}

      <label className="flex items-center justify-between gap-4">
        <span className="font-semibold">Passengers</span>
        <select
          value={props.passengers}
          onChange={(e) => {
            props.onPassengers(Number(e.target.value));
          }}
          className="min-h-12 rounded-[4px] border border-edge bg-transparent px-3 text-lg"
        >
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>

      {error === null ? null : (
        <p role="alert" className="font-semibold text-alert">
          {error}
        </p>
      )}

      <div className="sticky bottom-0 -mx-5 grid gap-2 border-t border-line bg-salt px-5 pt-3 pb-1">
        {props.signedIn ? (
          <button type="button" onClick={request} disabled={busy || !priced} className={primary}>
            {busy
              ? 'Requesting…'
              : props.chosen === null
                ? 'Request a ride'
                : priced
                  ? `Request ${TIER_NAME[props.chosen.tier]}`
                  : 'Fares are not set yet'}
          </button>
        ) : (
          <div className="grid gap-3">
            <a
              href={signInHref({ signUp: true, role: 'rider', returnTo: '/taxi' })}
              aria-disabled={props.sessionLoading}
              className={primary}
            >
              Create an account to request
            </a>
            <p>
              Already have an account?{' '}
              <a
                href={signInHref({ returnTo: '/taxi' })}
                className="font-semibold underline underline-offset-4"
              >
                Sign in
              </a>
            </p>
          </div>
        )}
      </div>
    </>
  );
}

function ActiveSheet(props: {
  ride: Ride;
  dropoffLabel: string;
  onChange: (ride: Ride | null) => void;
  onDone: () => void;
}) {
  const { ride } = props;
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);

  const minutes =
    ride.counterpartPosition === null
      ? null
      : estimatePickupMinutes(
          metresBetween(
            ride.counterpartPosition,
            ride.status === 'in_progress' ? ride.dropoff : ride.pickup,
          ),
        );

  const headline: Record<Ride['status'], string> = {
    requested: 'Looking for a driver',
    accepted:
      minutes === null
        ? 'Your driver is on the way'
        : `Your driver is about ${String(minutes)} min away`,
    arrived: 'Your driver is here',
    in_progress: minutes === null ? 'On your way' : `About ${String(minutes)} min to your drop-off`,
    completed: 'You have arrived',
    cancelled: ride.cancelledBy === 'driver' ? 'Your driver cancelled' : 'Ride cancelled',
  };

  const cancel = (): void => {
    setBusy(true);
    cancelRide(ride.id)
      .then(props.onChange)
      .catch((e: unknown) => {
        setProblem(e instanceof Error ? e.message : 'Could not cancel');
      })
      .finally(() => {
        setBusy(false);
        setConfirming(false);
      });
  };

  const share = (): void => {
    shareRide(ride.id)
      .then(({ token }) => {
        const url = `${window.location.origin}/ride/${token}`;
        setLink(url);
        if (typeof navigator.share === 'function') {
          void navigator.share({ title: 'Follow my Windscreen ride', url }).catch(() => undefined);
        }
      })
      .catch((e: unknown) => {
        setProblem(e instanceof Error ? e.message : 'Could not make a link');
      });
  };

  const finished = ride.status === 'completed' || ride.status === 'cancelled';
  return (
    <>
      <h1 className="display text-2xl" aria-live="polite">
        {headline[ride.status]}
      </h1>

      {ride.status === 'requested' ? (
        <p className="text-muted">
          Nearby drivers can see your request. If nobody takes it within 10 minutes it is cancelled
          and you can try again.
        </p>
      ) : null}

      {ride.vehicle === null ? null : (
        <div className="grid gap-1 border-y border-line py-3">
          <span className="text-lg font-semibold">
            {ride.vehicle.make} {ride.vehicle.model}
          </span>
          <span className="display tabular text-3xl">{ride.vehicle.plateNumber}</span>
          <span className="text-sm text-muted">Check the plate before you get in.</span>
        </div>
      )}

      {ride.pin !== null && (ride.status === 'accepted' || ride.status === 'arrived') ? (
        <RidePin pin={ride.pin} />
      ) : null}

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-muted">Car</dt>
        <dd className="text-right font-semibold">
          {ride.tier === 'xl' ? 'XL' : ride.tier[0]?.toUpperCase() + ride.tier.slice(1)}
        </dd>
        <dt className="text-muted">Fare</dt>
        <dd className="text-right font-semibold">{ride.quote.total.formatted}</dd>
      </dl>

      {problem === null ? null : (
        <p role="alert" className="font-semibold text-alert">
          {problem}
        </p>
      )}

      {finished ? (
        <button type="button" onClick={props.onDone} className={primary}>
          Done
        </button>
      ) : (
        <div className="grid gap-3">
          {ride.status === 'requested' ? null : (
            <button type="button" onClick={share} className={quiet}>
              Share my trip
            </button>
          )}
          {link === null ? null : (
            <p className="break-all text-sm">
              Anyone with this link can follow the car until the ride ends:{' '}
              <a href={link} className="font-semibold underline underline-offset-4">
                {link}
              </a>
            </p>
          )}
          {ride.status === 'in_progress' ? null : confirming ? (
            <div className="grid gap-2">
              <p className="font-semibold">Cancel this ride?</p>
              <div className="flex gap-3">
                <button type="button" onClick={cancel} disabled={busy} className={quiet}>
                  Yes, cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirming(false);
                  }}
                  className="font-semibold underline underline-offset-4"
                >
                  Keep ride
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setConfirming(true);
              }}
              className="justify-self-start font-semibold underline underline-offset-4"
            >
              Cancel ride
            </button>
          )}
        </div>
      )}
    </>
  );
}
