import {
  bigint,
  boolean,
  date,
  doublePrecision,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  primaryKey,
  uuid,
} from 'drizzle-orm/pg-core';
import type {
  DocumentContentType,
  DocumentKind,
  DocumentStatus,
  EligibilityProblem,
  RideRole,
  RideStatus,
  StandingIssue,
  TaxiTier,
  Vehicle,
} from '@windscreen/domain';

/**
 * Typed view of the tables created by the SQL files in ./migrations. The migrations are the
 * source of truth; this file must be kept in step with them, and the repository tests run
 * against a database built from the migrations to catch any drift.
 */
export const driverApplicationStatus = pgEnum('driver_application_status', [
  'pending',
  'approved',
  'rejected',
]);

export const driverApplications = pgTable('driver_applications', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: text('user_id').notNull(),
  status: driverApplicationStatus('status').notNull().default('pending'),
  plateNumber: text('plate_number').notNull(),
  vehicle: jsonb('vehicle').$type<Vehicle>().notNull(),
  registration: jsonb('registration')
    .$type<{ plateNumber: string; make: string; model: string; year: number }>()
    .notNull(),
  insurance: jsonb('insurance').$type<{ coversHire: boolean; expiresOn: string }>().notNull(),
  ownership: text('ownership').$type<'owned' | 'rented'>().notNull(),
  ownerPermissionProvided: boolean('owner_permission_provided').notNull(),
  assessedTier: text('assessed_tier').$type<TaxiTier>(),
  problems: jsonb('problems').$type<EligibilityProblem[]>().notNull().default([]),
  decidedBy: text('decided_by'),
  decisionReason: text('decision_reason'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditEvents = pgTable('audit_events', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  actorId: text('actor_id'),
  actorRoles: text('actor_roles').array().notNull().default([]),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id'),
  outcome: text('outcome').$type<'success' | 'denied' | 'failure'>().notNull(),
  requestId: text('request_id'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
});

export const driverDocuments = pgTable('driver_documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: text('user_id').notNull(),
  kind: text('kind').$type<DocumentKind>().notNull(),
  status: text('status').$type<DocumentStatus>().notNull().default('awaiting_upload'),
  storageKey: text('storage_key').notNull(),
  contentType: text('content_type').$type<DocumentContentType>().notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  sha256: text('sha256').notNull(),
  expiresOn: date('expires_on', { mode: 'string' }),
  reviewedBy: text('reviewed_by'),
  reviewNote: text('review_note'),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const drivers = pgTable('drivers', {
  userId: text('user_id').primaryKey(),
  applicationId: uuid('application_id').notNull(),
  tier: text('tier').$type<TaxiTier>().notNull(),
  ownership: text('ownership').$type<'owned' | 'rented'>().notNull(),
  plateNumber: text('plate_number').notNull(),
  vehicle: jsonb('vehicle').$type<Vehicle>().notNull(),
  status: text('status').$type<'active' | 'suspended'>().notNull().default('active'),
  suspendedBy: text('suspended_by').$type<'compliance' | 'staff'>(),
  suspensionReasons: jsonb('suspension_reasons').$type<StandingIssue[]>().notNull().default([]),
  verifiedOn: date('verified_on', { mode: 'string' }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Where each online driver was last seen: one row, overwritten. */
export const driverPresence = pgTable('driver_presence', {
  userId: text('user_id').primaryKey(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** The quote a ride was booked at, stored as shown to the rider. */
export interface StoredQuote {
  readonly lines: readonly { kind: string; label: string; cents: number }[];
  readonly totalCents: number;
  readonly commissionCents: number;
  readonly driverReceivesCents: number;
  readonly shareCents: readonly number[];
  readonly distanceMeters: number;
  readonly durationSeconds: number;
  readonly estimateSource: 'road-routing' | 'straight-line';
}

export interface StoredRideOptions {
  readonly passengers: number;
  readonly pets?: { count: number; inCarrier: boolean };
  readonly splitBetween?: number;
}

export const rides = pgTable('rides', {
  id: uuid('id').primaryKey().defaultRandom(),
  riderId: text('rider_id').notNull(),
  driverId: text('driver_id'),
  status: text('status').$type<RideStatus>().notNull().default('requested'),
  tier: text('tier').$type<TaxiTier>().notNull(),
  pickupLat: doublePrecision('pickup_lat').notNull(),
  pickupLng: doublePrecision('pickup_lng').notNull(),
  dropoffLat: doublePrecision('dropoff_lat').notNull(),
  dropoffLng: doublePrecision('dropoff_lng').notNull(),
  options: jsonb('options').$type<StoredRideOptions>().notNull(),
  quote: jsonb('quote').$type<StoredQuote>().notNull(),
  pin: text('pin'),
  pinAttempts: integer('pin_attempts').notNull().default(0),
  idempotencyKey: text('idempotency_key').notNull(),
  requestHash: text('request_hash').notNull(),
  version: integer('version').notNull().default(0),
  cancelledBy: text('cancelled_by').$type<RideRole>(),
  cancelReason: text('cancel_reason'),
  requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  arrivedAt: timestamp('arrived_at', { withTimezone: true }),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const ridePositions = pgTable(
  'ride_positions',
  {
    rideId: uuid('ride_id').notNull(),
    role: text('role').$type<RideRole>().notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    accuracyMeters: integer('accuracy_meters'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.rideId, table.role] })],
);

export const rideShares = pgTable('ride_shares', {
  id: uuid('id').primaryKey().defaultRandom(),
  rideId: uuid('ride_id').notNull(),
  tokenHash: text('token_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});

export const schema = {
  driverApplicationStatus,
  driverApplications,
  auditEvents,
  driverDocuments,
  drivers,
  rides,
  ridePositions,
  rideShares,
};
