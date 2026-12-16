import {
  DomainError,
  isInServiceArea,
  nearbyDrivers,
  PRESENCE_POLICY,
  summariseByTier,
  TAXI_TIERS,
  type LatLng,
  type NearbyDriver,
  type TaxiTier,
} from '@windscreen/domain';
import type { Principal } from '../../http/plugins/auth.ts';
import type { DriverProfileRepository } from '../drivers/driver-profiles.repository.ts';
import type { PresenceRepository } from './presence.repository.ts';

export interface PresenceServiceDeps {
  readonly presence: PresenceRepository;
  readonly profiles: DriverProfileRepository;
  readonly now: () => Date;
}

export interface NearbyView {
  readonly drivers: NearbyDriver[];
  readonly byTier: Record<TaxiTier, { count: number; minutesAway: number | null }>;
}

/** Who is on the road. Only approved drivers in good standing can be online. */
export class PresenceService {
  readonly #deps: PresenceServiceDeps;

  public constructor(deps: PresenceServiceDeps) {
    this.#deps = deps;
  }

  #since(): Date {
    return new Date(this.#deps.now().getTime() - PRESENCE_POLICY.staleAfterSeconds * 1_000);
  }

  /** Go online, or report a new position while online. Called every few seconds by the driver's phone. */
  public async report(principal: Principal, position: LatLng): Promise<void> {
    const profile = await this.#deps.profiles.find(principal.userId);
    if (profile?.status !== 'active') {
      throw new DomainError('NOT_ELIGIBLE', 'Only approved drivers in good standing can go online');
    }
    if (!isInServiceArea(position)) {
      throw new DomainError('OUT_OF_SERVICE_AREA', 'You are outside Grenada', {
        violations: [{ path: 'lat', message: 'Outside Grenada' }],
      });
    }
    await this.#deps.presence.upsert(principal.userId, position, this.#deps.now());
  }

  public async goOffline(principal: Principal): Promise<void> {
    await this.#deps.presence.remove(principal.userId);
  }

  /** Whether this driver is currently shown as online, and where they were last seen. */
  public mine(principal: Principal): Promise<LatLng | null> {
    return this.#deps.presence.find(principal.userId, this.#since());
  }

  /** Cars near a point for the rider's map: blurred, no identity, nearest first. */
  public async nearby(point: LatLng, radiusMeters?: number): Promise<NearbyView> {
    const rows = await this.#deps.presence.listAvailable(this.#since());
    const drivers = nearbyDrivers(
      rows.map((r) => ({ position: r.position, tier: r.tier })),
      point,
      radiusMeters,
    );
    return { drivers, byTier: summariseByTier(drivers, TAXI_TIERS) };
  }
}
