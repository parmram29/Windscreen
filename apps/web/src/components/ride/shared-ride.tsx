'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api-client';
import type { Point, RideStatus } from '@/lib/ride-api';
import { TaxiMap } from './taxi-map';

interface Shared {
  readonly status: RideStatus;
  readonly vehicle: { make: string; model: string; plateNumber: string } | null;
  readonly driverPosition: Point | null;
  readonly dropoff: Point;
}

const HEADLINE: Record<RideStatus, string> = {
  requested: 'Waiting for a driver',
  accepted: 'A driver is on the way to pick them up',
  arrived: 'The driver has arrived',
  in_progress: 'On the way',
  completed: 'The trip has finished',
  cancelled: 'The trip was cancelled',
};

/** What a friend sees from a share link: the car, its plate, where it is and where it is going. */
export function SharedRide({ token }: { token: string }) {
  const [shared, setShared] = useState<Shared | null>(null);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = (): void => {
      api<Shared>('GET', `/shared-rides/${encodeURIComponent(token)}`)
        .then((s) => {
          if (alive) setShared(s);
        })
        .catch(() => {
          if (alive) setGone(true);
        });
    };
    load();
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') load();
    }, 5_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [token]);

  if (gone) {
    return (
      <section className="mx-auto grid w-full max-w-xl gap-3 px-5 py-10">
        <h1 className="display text-3xl">This link has stopped working</h1>
        <p className="text-muted">
          Trip links end when the ride does, or after a few hours. Ask your friend for a new one if
          they are still travelling.
        </p>
      </section>
    );
  }
  if (shared === null) return <div className="min-h-64" aria-hidden />;

  const over = shared.status === 'completed' || shared.status === 'cancelled';
  return (
    <div className="grid min-h-0 flex-1 grid-rows-[minmax(16rem,1fr)_auto]">
      <TaxiMap
        me={null}
        pickup={null}
        dropoff={shared.dropoff}
        cars={[]}
        driver={over ? null : shared.driverPosition}
        picking={null}
        onCentre={() => undefined}
        focus={null}
        phase="trip"
        label="Map showing the car and where it is going"
      />
      <div className="grid gap-3 border-t border-line px-5 py-5">
        <h1 className="display text-2xl" aria-live="polite">
          {HEADLINE[shared.status]}
        </h1>
        {shared.vehicle === null ? null : (
          <p>
            <span className="font-semibold">
              {shared.vehicle.make} {shared.vehicle.model}
            </span>
            , plate <span className="display tabular text-xl">{shared.vehicle.plateNumber}</span>
          </p>
        )}
        <p className="text-sm text-muted">
          You are following a trip someone shared with you. Their name and pick-up are not shown.
        </p>
      </div>
    </div>
  );
}
