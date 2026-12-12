import { fromCents, RIDE_STATUSES, TAXI_TIERS } from '@windscreen/domain';
import { z } from 'zod';
import { MoneyView, toMoneyView } from '../../http/money.ts';
import type { StoredRide } from './rides.repository.ts';
import type { RideForParticipant, SharedRide } from './rides.service.ts';

const LatLngBody = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const RideRequestBody = z.strictObject({
  pickup: LatLngBody,
  dropoff: LatLngBody,
  tier: z.enum(TAXI_TIERS),
  options: z
    .strictObject({
      passengers: z.number().int().min(1).max(14).default(1),
      pets: z
        .strictObject({ count: z.number().int().min(1).max(5), inCarrier: z.boolean() })
        .optional(),
      splitBetween: z.number().int().min(2).max(14).optional(),
    })
    .default({ passengers: 1 }),
});

/** Required on ride booking, so a retried request on a bad connection never books twice. */
export const IdempotencyHeaders = z.object({
  'idempotency-key': z
    .string()
    .regex(/^[A-Za-z0-9_-]{16,64}$/, 'Send a random key of 16 to 64 letters, digits, - or _'),
});

export const RideIdParams = z.strictObject({ id: z.uuid() });
export const StartBody = z.strictObject({ pin: z.string().regex(/^[0-9]{4}$/, 'Four digits') });
export const CancelBody = z.strictObject({ reason: z.string().trim().min(1).max(200).optional() });
export const OpenRequestsQuery = z.strictObject({
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const LocationBody = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyMeters: z.number().int().min(0).max(10_000).optional(),
});

/** 32 random bytes in base64url. Checked before any lookup so junk never reaches the database. */
export const ShareTokenParams = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

// ---- Responses -----------------------------------------------------------------------------

const LatLngView = z.object({ lat: z.number(), lng: z.number() });
const PositionView = LatLngView.extend({
  accuracyMeters: z.number().int().nullable(),
  recordedAt: z.iso.datetime(),
});
const VehicleView = z.object({
  make: z.string(),
  model: z.string(),
  plateNumber: z.string(),
  tier: z.enum(TAXI_TIERS),
});

const RideQuoteView = z.object({
  lines: z.array(z.object({ kind: z.string(), label: z.string(), amount: MoneyView })),
  total: MoneyView,
  commission: MoneyView,
  driverReceives: MoneyView,
  shares: z.array(MoneyView),
  distanceMeters: z.number().int(),
  durationSeconds: z.number().int(),
  estimateSource: z.enum(['road-routing', 'straight-line']),
});

export const RideView = z.object({
  id: z.uuid(),
  yourRole: z.enum(['rider', 'driver']),
  status: z.enum(RIDE_STATUSES),
  tier: z.enum(TAXI_TIERS),
  pickup: LatLngView,
  dropoff: LatLngView,
  passengers: z.number().int(),
  quote: RideQuoteView,
  /** Shown to the rider only, until the ride starts. The rider reads it out to the driver. */
  pin: z.string().nullable(),
  vehicle: VehicleView.nullable(),
  /** The other person's latest position while location sharing is on for this step. */
  counterpartPosition: PositionView.nullable(),
  requestedAt: z.iso.datetime(),
  acceptedAt: z.iso.datetime().nullable(),
  arrivedAt: z.iso.datetime().nullable(),
  startedAt: z.iso.datetime().nullable(),
  completedAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
  cancelledBy: z.enum(['rider', 'driver']).nullable(),
});

/** What a driver sees before accepting: where and how much, nothing about who. */
export const OpenRequestView = z.object({
  id: z.uuid(),
  tier: z.enum(TAXI_TIERS),
  pickup: LatLngView,
  dropoff: LatLngView,
  passengers: z.number().int(),
  pets: z.boolean(),
  quote: RideQuoteView,
  requestedAt: z.iso.datetime(),
});

export const ShareView = z.object({
  /** Shown once. The link is `/shared-rides/<token>`; only a hash is kept on the server. */
  token: z.string(),
  expiresAt: z.iso.datetime(),
});

/** What a trusted contact sees through a share link. No rider identity, PIN or pick-up point. */
export const SharedRideView = z.object({
  status: z.enum(RIDE_STATUSES),
  vehicle: VehicleView.nullable(),
  driverPosition: PositionView.nullable(),
  dropoff: LatLngView,
});

const iso = (d: Date | null): string | null => d?.toISOString() ?? null;

function quoteView(ride: StoredRide): z.infer<typeof RideQuoteView> {
  const q = ride.quote;
  return {
    lines: q.lines.map((l) => ({
      kind: l.kind,
      label: l.label,
      amount: toMoneyView(fromCents(l.cents)),
    })),
    total: toMoneyView(fromCents(q.totalCents)),
    commission: toMoneyView(fromCents(q.commissionCents)),
    driverReceives: toMoneyView(fromCents(q.driverReceivesCents)),
    shares: q.shareCents.map((c) => toMoneyView(fromCents(c))),
    distanceMeters: q.distanceMeters,
    durationSeconds: q.durationSeconds,
    estimateSource: q.estimateSource,
  };
}

function vehicleView(view: {
  driver: RideForParticipant['driver'];
}): z.infer<typeof VehicleView> | null {
  const d = view.driver;
  return d === null
    ? null
    : { make: d.vehicle.make, model: d.vehicle.model, plateNumber: d.plateNumber, tier: d.tier };
}

function positionView(
  p: RideForParticipant['counterpartPosition'],
): z.infer<typeof PositionView> | null {
  return p === null
    ? null
    : {
        lat: p.lat,
        lng: p.lng,
        accuracyMeters: p.accuracyMeters,
        recordedAt: p.recordedAt.toISOString(),
      };
}

export function toRideView(view: RideForParticipant): z.infer<typeof RideView> {
  const { ride, role } = view;
  return {
    id: ride.id,
    yourRole: role,
    status: ride.status,
    tier: ride.tier,
    pickup: { lat: ride.pickupLat, lng: ride.pickupLng },
    dropoff: { lat: ride.dropoffLat, lng: ride.dropoffLng },
    passengers: ride.options.passengers,
    quote: quoteView(ride),
    pin: role === 'rider' ? ride.pin : null,
    vehicle: vehicleView(view),
    counterpartPosition: positionView(view.counterpartPosition),
    requestedAt: ride.requestedAt.toISOString(),
    acceptedAt: iso(ride.acceptedAt),
    arrivedAt: iso(ride.arrivedAt),
    startedAt: iso(ride.startedAt),
    completedAt: iso(ride.completedAt),
    cancelledAt: iso(ride.cancelledAt),
    cancelledBy: ride.cancelledBy,
  };
}

export function toOpenRequestView(ride: StoredRide): z.infer<typeof OpenRequestView> {
  return {
    id: ride.id,
    tier: ride.tier,
    pickup: { lat: ride.pickupLat, lng: ride.pickupLng },
    dropoff: { lat: ride.dropoffLat, lng: ride.dropoffLng },
    passengers: ride.options.passengers,
    pets: ride.options.pets !== undefined,
    quote: quoteView(ride),
    requestedAt: ride.requestedAt.toISOString(),
  };
}

export function toSharedRideView(shared: SharedRide): z.infer<typeof SharedRideView> {
  return {
    status: shared.ride.status,
    vehicle: vehicleView(shared),
    driverPosition: positionView(shared.driverPosition),
    dropoff: { lat: shared.ride.dropoffLat, lng: shared.ride.dropoffLng },
  };
}
