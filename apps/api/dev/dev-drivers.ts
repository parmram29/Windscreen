/**
 * DEVELOPMENT ONLY. Puts a handful of pretend taxis on the map so the rider screens can be tried
 * without real drivers. The cars drive along real bus-route roads, answer ride requests, collect
 * the rider and finish the trip. They are rows in the local database, named "sim-driver-N", and the
 * script refuses to run in production.
 *
 * Run (with the API's environment, after `npm run db:migrate`): npm run dev:drivers
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { distanceMeters, type LatLng, type TaxiTier } from '@windscreen/domain';
import { eq } from 'drizzle-orm';
import { loadEnv } from '../src/config/env.ts';
import { createContainer } from '../src/container.ts';
import { driverApplications, drivers, rides } from '../src/infra/db/schema.ts';
import type { Principal } from '../src/http/plugins/auth.ts';

const env = loadEnv();
if (env.NODE_ENV === 'production') {
  console.error('The simulated drivers are for development only.');
  process.exit(1);
}

const COUNT = Number(process.env['SIM_DRIVERS'] ?? 10);
const TICK_MS = 3_000;
const STEP_METERS = 45;

const shapes = Object.values(
  JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../web/public/map/route-shapes.json'), 'utf8'),
  ) as Record<string, [number, number][]>,
)
  .filter((line) => line.length > 20)
  .map((line) => line.map(([lat, lng]): LatLng => ({ lat, lng })));

const { deps, database } = await createContainer(env);
const db = database.db;

interface Job {
  rideId: string;
  phase: 'to-pickup' | 'at-pickup' | 'to-dropoff';
  target: LatLng;
  waitedTicks: number;
}
interface Car {
  readonly userId: string;
  readonly tier: TaxiTier;
  readonly principal: Principal;
  readonly line: LatLng[];
  index: number;
  forward: boolean;
  position: LatLng;
  job: Job | null;
}

const tierFor = (i: number): TaxiTier => (i % 5 === 3 ? 'xl' : i % 5 === 4 ? 'deluxe' : 'standard');

async function seed(i: number): Promise<Car> {
  const userId = `sim-driver-${String(i)}`;
  const tier = tierFor(i);
  const [existing] = await db.select().from(drivers).where(eq(drivers.userId, userId));
  if (existing === undefined) {
    const vehicle = {
      make: 'Toyota',
      model: tier === 'xl' ? 'Hiace' : 'Corolla',
      year: 2021,
      passengerSeats: tier === 'xl' ? 10 : 4,
      vehicleClass: tier === 'deluxe' ? ('luxury' as const) : ('standard' as const),
    };
    const [application] = await db
      .insert(driverApplications)
      .values({
        userId,
        status: 'approved',
        plateNumber: `SIM ${String(100 + i)}`,
        vehicle,
        registration: {
          plateNumber: `SIM ${String(100 + i)}`,
          make: vehicle.make,
          model: vehicle.model,
          year: 2021,
        },
        insurance: { coversHire: true, expiresOn: '2030-01-01' },
        ownership: 'owned',
        ownerPermissionProvided: false,
        assessedTier: tier,
      })
      .returning();
    if (application === undefined) throw new Error('could not seed an application');
    await db.insert(drivers).values({
      userId,
      applicationId: application.id,
      tier,
      ownership: 'owned',
      plateNumber: `SIM ${String(100 + i)}`,
      vehicle,
      verifiedOn: new Date().toISOString().slice(0, 10),
    });
  }
  const line = shapes[(i * 7) % shapes.length] ?? [];
  const index = Math.floor(Math.random() * line.length);
  return {
    userId,
    tier,
    principal: { userId, roles: new Set(['driver']) },
    line,
    index,
    forward: Math.random() > 0.5,
    position: line[index] ?? { lat: 12.05, lng: -61.75 },
    job: null,
  };
}

/** Moves toward a point by up to `meters`; returns true on arrival. */
function stepToward(car: Car, target: LatLng, meters: number): boolean {
  const d = distanceMeters(car.position, target);
  if (d <= meters) {
    car.position = target;
    return true;
  }
  const f = meters / d;
  car.position = {
    lat: car.position.lat + (target.lat - car.position.lat) * f,
    lng: car.position.lng + (target.lng - car.position.lng) * f,
  };
  return false;
}

/** Drives along the car's road when it has no passenger. */
function cruise(car: Car): void {
  let budget = STEP_METERS;
  for (let guard = 0; guard < 20 && budget > 0; guard += 1) {
    const next = car.line[car.index + (car.forward ? 1 : -1)];
    if (next === undefined) {
      car.forward = !car.forward;
      continue;
    }
    const d = distanceMeters(car.position, next);
    if (d > budget) {
      stepToward(car, next, budget);
      return;
    }
    budget -= d;
    car.position = next;
    car.index += car.forward ? 1 : -1;
  }
}

const cars: Car[] = [];
for (let i = 1; i <= COUNT; i += 1) cars.push(await seed(i));
console.log(`${String(cars.length)} simulated drivers are on the road. Press Ctrl+C to stop.`);

async function tick(): Promise<void> {
  // Offer open requests to the nearest idle car of the right tier.
  const idle = cars.filter((c) => c.job === null);
  const seen = new Set<string>();
  for (const tier of new Set(idle.map((c) => c.tier))) {
    const lead = idle.find((c) => c.tier === tier);
    if (lead === undefined) continue;
    const open = await deps.rides.openRequests(lead.principal, 10);
    for (const request of open) {
      if (seen.has(request.id)) continue;
      const pickup = { lat: request.pickupLat, lng: request.pickupLng };
      const candidates = idle
        .filter((c) => c.tier === tier && c.job === null)
        .sort((a, b) => distanceMeters(a.position, pickup) - distanceMeters(b.position, pickup));
      const car = candidates[0];
      if (car === undefined) continue;
      seen.add(request.id);
      try {
        await deps.rides.act(car.principal, request.id, { type: 'accept' }, crypto.randomUUID());
        car.job = { rideId: request.id, phase: 'to-pickup', target: pickup, waitedTicks: 0 };
        console.log(`${car.userId} accepted ride ${request.id.slice(0, 8)}`);
      } catch (error) {
        console.log(`${car.userId} could not accept: ${(error as Error).message}`);
      }
    }
  }

  for (const car of cars) {
    const job = car.job;
    try {
      if (job === null) {
        cruise(car);
      } else if (job.phase === 'at-pickup') {
        job.waitedTicks += 1;
        if (job.waitedTicks >= 3) {
          // The rider reads the PIN out; the pretend driver reads it from the database instead.
          const [ride] = await db.select().from(rides).where(eq(rides.id, job.rideId));
          if (ride?.status === 'cancelled' || ride === undefined) {
            car.job = null;
          } else if (ride.pin !== null) {
            await deps.rides.act(
              car.principal,
              job.rideId,
              { type: 'start', pin: ride.pin },
              crypto.randomUUID(),
            );
            job.phase = 'to-dropoff';
            job.target = { lat: ride.dropoffLat, lng: ride.dropoffLng };
          }
        }
      } else if (stepToward(car, job.target, STEP_METERS * 1.5)) {
        if (job.phase === 'to-pickup') {
          await deps.rides.act(car.principal, job.rideId, { type: 'arrive' }, crypto.randomUUID());
          job.phase = 'at-pickup';
        } else {
          await deps.rides.act(
            car.principal,
            job.rideId,
            { type: 'complete' },
            crypto.randomUUID(),
          );
          console.log(`${car.userId} finished ride ${job.rideId.slice(0, 8)}`);
          car.job = null;
        }
      }
      await deps.presence.report(car.principal, car.position);
      if (car.job !== null) {
        await deps.rides
          .updateLocation(car.principal, car.job.rideId, car.position)
          .catch(() => undefined);
      }
    } catch (error) {
      // The rider cancelled, or the ride changed under us: go back to cruising.
      console.log(`${car.userId}: ${(error as Error).message}`);
      car.job = null;
    }
  }
}

let stopping = false;
const timer = setInterval(() => {
  if (stopping) return;
  tick().catch((error: unknown) => {
    console.error(error);
  });
}, TICK_MS);
const stop = async (): Promise<void> => {
  stopping = true;
  clearInterval(timer);
  for (const car of cars) await deps.presence.goOffline(car.principal);
  await database.close();
  process.exit(0);
};
process.once('SIGINT', () => {
  void stop();
});
process.once('SIGTERM', () => {
  void stop();
});
