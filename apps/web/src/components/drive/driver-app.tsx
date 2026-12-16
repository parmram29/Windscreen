'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getMyApplication, type MyApplication } from '@/lib/drivers-api';
import {
  getPresence,
  goOffline,
  metresBetween,
  openRequests,
  reportPresence,
  rideStep,
  sendRideLocation,
  startRide,
  cancelRide,
  currentRide,
  getRide,
  GRENADA_CENTRE,
  type OpenRequest,
  type Point,
  type Ride,
} from '@/lib/ride-api';
import { signInHref, useSession } from '@/lib/use-session';
import { useLocation } from '@/lib/use-ride-data';
import { RideMap } from '@/components/ride/ride-map';

const primary =
  'inline-flex min-h-12 w-full items-center justify-center rounded-[4px] bg-ink px-6 font-semibold text-salt hover:bg-ink/90 disabled:opacity-50';
const quiet =
  'inline-flex min-h-12 items-center justify-center rounded-[4px] px-6 font-semibold text-ink ring-1 ring-inset ring-ink hover:bg-ink hover:text-salt disabled:opacity-50';

const km = (m: number): string =>
  m < 950 ? `${String(Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`;
const message = (e: unknown, fallback: string): string =>
  e instanceof Error ? e.message : fallback;

/** The driver's home: go online, see ride requests near you, and run the ride you accepted. */
export function DriverApp() {
  const session = useSession();
  const [application, setApplication] = useState<MyApplication | null | undefined>(undefined);

  useEffect(() => {
    if (session.status !== 'signed-in') return;
    getMyApplication()
      .then(setApplication)
      .catch(() => {
        setApplication(null);
      });
  }, [session.status]);

  if (session.status === 'loading') return <div className="min-h-64" aria-hidden />;

  if (session.status === 'anonymous') {
    return (
      <section className="mx-auto grid w-full max-w-xl gap-5 px-5 py-8">
        <h1 className="display text-4xl">Drive with Windscreen</h1>
        <p className="text-muted">
          Take ride requests from people near you and keep the whole fare. Before your first ride we
          check your documents once, and again whenever one runs out.
        </p>
        <a
          href={signInHref({ signUp: true, role: 'driver', returnTo: '/drive/verify' })}
          className={primary}
        >
          Create a driver account
        </a>
        <p>
          Already a driver?{' '}
          <a
            href={signInHref({ returnTo: '/drive' })}
            className="font-semibold underline underline-offset-4"
          >
            Sign in
          </a>
        </p>
        <p>
          <Link href="/drivers" className="font-semibold underline underline-offset-4">
            How pay and verification work
          </Link>
        </p>
      </section>
    );
  }

  if (application === undefined) return <div className="min-h-64" aria-hidden />;

  if (application === null || application.status !== 'approved' || !application.eligible) {
    return (
      <section className="mx-auto grid w-full max-w-xl gap-5 px-5 py-8">
        <h1 className="display text-3xl">
          {application === null
            ? 'Verify your vehicle to start driving'
            : application.status === 'rejected'
              ? 'Your application was not approved'
              : 'Your documents are being checked'}
        </h1>
        <p className="text-muted">
          {application === null
            ? 'Send your registration, insurance, licence and a photo of your car. A person reviews them before you can take rides.'
            : application.status === 'rejected'
              ? (application.decisionReason ?? 'Open the checklist to see what to fix.')
              : 'You can go online as soon as a reviewer approves them. Nothing more to do unless we ask for a better photo.'}
        </p>
        <Link href="/drive/verify" className={primary}>
          {application === null ? 'Start verification' : 'See your documents'}
        </Link>
      </section>
    );
  }

  return <Online tier={application.tier} />;
}

function Online({ tier }: { tier: MyApplication['tier'] }) {
  const location = useLocation();
  const [online, setOnline] = useState(false);
  const [ride, setRide] = useState<Ride | null>(null);
  const [requests, setRequests] = useState<OpenRequest[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const position = location.position;
  const positionRef = useRef<Point | null>(null);
  useEffect(() => {
    positionRef.current = position;
  });

  // Where this driver was left last time: online or off, and any ride still running.
  useEffect(() => {
    void Promise.allSettled([getPresence(), currentRide()]).then(([p, r]) => {
      if (p.status === 'fulfilled') setOnline(p.value.online);
      if (r.status === 'fulfilled') setRide(r.value);
      setLoaded(true);
    });
    location.request();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const activeRide = ride !== null && ['accepted', 'arrived', 'in_progress'].includes(ride.status);

  // While online, say where we are every few seconds. Silence for 45 s and riders stop seeing us.
  useEffect(() => {
    if (!online) return;
    const send = (): void => {
      const at = positionRef.current;
      if (at === null) return;
      reportPresence(at).catch((e: unknown) => {
        setProblem(message(e, 'Could not share your position'));
      });
      if (ride !== null && activeRide) void sendRideLocation(ride.id, at).catch(() => undefined);
    };
    send();
    const timer = setInterval(send, 4_000);
    return () => {
      clearInterval(timer);
    };
  }, [online, activeRide, ride?.id, position === null]); // eslint-disable-line react-hooks/exhaustive-deps

  // New requests while waiting.
  useEffect(() => {
    if (!online || activeRide) return;
    const load = (): void => {
      openRequests()
        .then(setRequests)
        .catch(() => undefined);
    };
    load();
    const timer = setInterval(load, 4_000);
    return () => {
      clearInterval(timer);
    };
  }, [online, activeRide]);

  // Keep the running ride fresh (the rider may cancel).
  useEffect(() => {
    if (ride === null || !activeRide) return;
    const timer = setInterval(() => {
      getRide(ride.id)
        .then(setRide)
        .catch(() => undefined);
    }, 4_000);
    return () => {
      clearInterval(timer);
    };
  }, [ride?.id, activeRide]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (): void => {
    setBusy(true);
    setProblem(null);
    const at = positionRef.current;
    const action = online
      ? goOffline().then(() => {
          setOnline(false);
          setRequests([]);
        })
      : at === null
        ? Promise.reject(
            new Error('Waiting for your position. Allow location for this site, then try again.'),
          )
        : reportPresence(at).then(() => {
            setOnline(true);
          });
    action
      .catch((e: unknown) => {
        setProblem(message(e, 'Could not change your status'));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const run = useCallback((task: () => Promise<Ride>): void => {
    setBusy(true);
    setProblem(null);
    task()
      .then(setRide)
      .catch((e: unknown) => {
        setProblem(message(e, 'That did not work. Try again'));
      })
      .finally(() => {
        setBusy(false);
      });
  }, []);

  const accept = (r: OpenRequest): void => {
    run(() => rideStep(r.id, 'accept'));
  };

  const centre = position ?? GRENADA_CENTRE;
  return (
    <div className="grid min-h-[calc(100dvh-8rem)] lg:grid-cols-[27rem_1fr]">
      <div className="order-2 grid content-start gap-5 px-5 py-5 lg:order-1">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="display text-3xl">{online ? 'You are online' : 'You are offline'}</h1>
            <p className="text-muted">
              {loaded && tier !== null ? `Taking ${tier === 'xl' ? 'XL' : tier} rides. ` : ''}
              {location.state === 'denied'
                ? 'Location is off for this site.'
                : position === null
                  ? 'Finding your position…'
                  : online
                    ? 'Riders near you can see your car.'
                    : 'Riders cannot see you.'}
            </p>
          </div>
        </div>

        {activeRide ? null : (
          <button
            type="button"
            onClick={toggle}
            disabled={busy || !loaded}
            className={online ? quiet : primary}
          >
            {online ? 'Go offline' : 'Go online'}
          </button>
        )}

        {problem === null ? null : (
          <p role="alert" className="font-semibold text-alert">
            {problem}
          </p>
        )}

        {ride !== null && ride.status !== 'cancelled' && ride.status !== 'completed' ? (
          <TripCard ride={ride} here={position} busy={busy} run={run} />
        ) : ride !== null ? (
          <FinishedCard
            ride={ride}
            onDone={() => {
              setRide(null);
            }}
          />
        ) : online ? (
          <section aria-labelledby="requests">
            <h2 id="requests" className="text-lg font-semibold">
              Ride requests
            </h2>
            {requests.length === 0 ? (
              <p className="text-muted">
                Nobody is asking for a ride near you right now. Stay on this screen.
              </p>
            ) : (
              <ul>
                {requests.map((r) => (
                  <li key={r.id} className="grid gap-2 border-b border-line py-4">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-lg font-semibold">
                        {position === null
                          ? ''
                          : `${km(metresBetween(position, r.pickup))} to pick-up`}
                      </span>
                      <span className="text-lg font-semibold">
                        {r.quote.driverReceives.formatted}
                      </span>
                    </div>
                    <p className="text-muted">
                      {km(r.quote.distanceMeters)} trip, about{' '}
                      {String(Math.max(1, Math.round(r.quote.durationSeconds / 60)))} min,{' '}
                      {String(r.passengers)} {r.passengers === 1 ? 'passenger' : 'passengers'}
                      {r.pets ? ', with a pet' : ''}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        accept(r);
                      }}
                      disabled={busy}
                      className={primary}
                    >
                      Accept
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </div>

      <div className="order-1 h-[40dvh] lg:order-2 lg:h-auto">
        <RideMap
          me={position}
          pickup={ride !== null && activeRide ? ride.pickup : null}
          dropoff={ride !== null && activeRide ? ride.dropoff : null}
          cars={[]}
          driver={null}
          picking={null}
          onCentre={() => undefined}
          focus={position ?? centre}
          label="Map showing your position and the ride you are on"
        />
      </div>
    </div>
  );
}

function TripCard({
  ride,
  here,
  busy,
  run,
}: {
  ride: Ride;
  here: Point | null;
  busy: boolean;
  run: (task: () => Promise<Ride>) => void;
}) {
  const [pin, setPin] = useState('');
  const toward = ride.status === 'in_progress' ? ride.dropoff : ride.pickup;
  const nav = `https://www.openstreetmap.org/directions?route=${here === null ? '' : `${String(here.lat)}%2C${String(here.lng)}`}%3B${String(toward.lat)}%2C${String(toward.lng)}`;
  return (
    <section aria-labelledby="trip" className="grid gap-4">
      <h2 id="trip" className="display text-2xl">
        {ride.status === 'accepted'
          ? 'Go to the pick-up'
          : ride.status === 'arrived'
            ? 'Waiting for your rider'
            : 'Taking your rider to the drop-off'}
      </h2>
      <p className="text-muted">
        {here === null ? '' : `${km(metresBetween(here, toward))} away. `}
        Fare {ride.quote.driverReceives.formatted}, the whole amount is yours.
      </p>
      <a
        href={nav}
        target="_blank"
        rel="noreferrer"
        className="font-semibold underline underline-offset-4"
      >
        Open directions
      </a>

      {ride.status === 'accepted' ? (
        <button
          type="button"
          disabled={busy}
          className={primary}
          onClick={() => {
            run(() => rideStep(ride.id, 'arrive'));
          }}
        >
          I have arrived
        </button>
      ) : null}
      {ride.status === 'arrived' ? (
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => startRide(ride.id, pin));
          }}
        >
          <label className="grid gap-1 font-semibold">
            Rider’s 4-digit PIN
            <input
              inputMode="numeric"
              autoComplete="off"
              pattern="[0-9]{4}"
              maxLength={4}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value.replace(/\D/g, ''));
              }}
              className="min-h-14 rounded-[4px] border border-edge bg-transparent px-3 text-3xl tracking-[0.4em]"
            />
          </label>
          <button type="submit" disabled={busy || pin.length !== 4} className={primary}>
            Start ride
          </button>
        </form>
      ) : null}
      {ride.status === 'in_progress' ? (
        <button
          type="button"
          disabled={busy}
          className={primary}
          onClick={() => {
            run(() => rideStep(ride.id, 'complete'));
          }}
        >
          Complete ride
        </button>
      ) : null}
      {ride.status === 'in_progress' ? null : (
        <button
          type="button"
          disabled={busy}
          className="justify-self-start font-semibold underline underline-offset-4"
          onClick={() => {
            run(() => cancelRide(ride.id));
          }}
        >
          Cancel ride
        </button>
      )}
    </section>
  );
}

function FinishedCard({ ride, onDone }: { ride: Ride; onDone: () => void }) {
  return (
    <section className="grid gap-4">
      <h2 className="display text-2xl">
        {ride.status === 'completed'
          ? 'Ride complete'
          : ride.cancelledBy === 'rider'
            ? 'The rider cancelled'
            : 'Ride cancelled'}
      </h2>
      {ride.status === 'completed' ? (
        <p className="text-lg">
          Collect <span className="font-semibold">{ride.quote.driverReceives.formatted}</span> from
          your rider. Windscreen takes none of it.
        </p>
      ) : null}
      <button type="button" onClick={onDone} className={primary}>
        Back to requests
      </button>
    </section>
  );
}
